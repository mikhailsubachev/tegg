// L6 helper (slice EX-1, docs/contracts/v1-export.md §5): what is in an exported PDF, as JSON on stdout. Test code.
// Compiled with `swiftc -O pdfinfo.swift -o <tmp>/pdfinfo` by app/e2e/helpers/export.ts, and run as
//
//   pdfinfo <file.pdf>
//
// { title, pages: [{ width, height, text, lines: [{ text, x, y, w, h }], images: [{ name, pw, ph, x, y, w, h }], links: [url], render }] }
//
// Points; `y` counts from the top of the page. `lines` are PDFKit's lines of text with their boxes. `images` are the pictures
// the page draws (also inside form objects): `pw` × `ph` pixels, and where they are drawn. `render` is the SHA-256 of the
// page's pixels at 1 px per point on white, so two PDFs that look the same have the same values. `corner` is the colour of
// the page's top left pixel and `ink` how many pixels are darker than a third (0…1).
import AppKit
import CryptoKit
import PDFKit

func fail(_ s: String) -> Never { FileHandle.standardError.write((s + "\n").data(using: .utf8)!); exit(1) }
guard CommandLine.arguments.count == 2 else { fail("usage: pdfinfo <file.pdf>") }
guard let doc = PDFDocument(url: URL(fileURLWithPath: CommandLine.arguments[1])) else { fail("not a PDF: \(CommandLine.arguments[1])") }

final class Walk {
  var ctm = CGAffineTransform.identity
  var stack: [CGAffineTransform] = []
  var found: [(name: String, pw: Int, ph: Int, rect: CGRect)] = []
  var depth = 0
}
let table = CGPDFOperatorTableCreate()!
func walk(_ info: UnsafeMutableRawPointer?) -> Walk { Unmanaged<Walk>.fromOpaque(info!).takeUnretainedValue() }
CGPDFOperatorTableSetCallback(table, "q") { _, info in let w = walk(info); w.stack.append(w.ctm) }
CGPDFOperatorTableSetCallback(table, "Q") { _, info in let w = walk(info); if let m = w.stack.popLast() { w.ctm = m } }
CGPDFOperatorTableSetCallback(table, "cm") { s, info in
  var v = [CGPDFReal](repeating: 0, count: 6)
  for i in (0..<6).reversed() { if !CGPDFScannerPopNumber(s, &v[i]) { return } }
  let w = walk(info)
  w.ctm = CGAffineTransform(a: v[0], b: v[1], c: v[2], d: v[3], tx: v[4], ty: v[5]).concatenating(w.ctm)
}
CGPDFOperatorTableSetCallback(table, "Do") { s, info in
  let w = walk(info)
  var name: UnsafePointer<Int8>?
  guard CGPDFScannerPopName(s, &name), let n = name else { return }
  let content = CGPDFScannerGetContentStream(s)
  guard let object = CGPDFContentStreamGetResource(content, "XObject", n) else { return }
  var stream: CGPDFStreamRef?
  guard CGPDFObjectGetValue(object, .stream, &stream), let st = stream, let dict = CGPDFStreamGetDictionary(st) else { return }
  var subtype: UnsafePointer<Int8>?
  guard CGPDFDictionaryGetName(dict, "Subtype", &subtype), let sub = subtype else { return }
  if String(cString: sub) == "Image" {
    var pw: CGPDFInteger = 0, ph: CGPDFInteger = 0
    CGPDFDictionaryGetInteger(dict, "Width", &pw)
    CGPDFDictionaryGetInteger(dict, "Height", &ph)
    w.found.append((String(cString: n), pw, ph, CGRect(x: 0, y: 0, width: 1, height: 1).applying(w.ctm)))
  } else if String(cString: sub) == "Form", w.depth < 12 {
    let saved = w.ctm
    let savedStack = w.stack
    var array: CGPDFArrayRef?
    if CGPDFDictionaryGetArray(dict, "Matrix", &array), let a = array {
      var v = [CGPDFReal](repeating: 0, count: 6)
      for i in 0..<6 { CGPDFArrayGetNumber(a, i, &v[i]) }
      w.ctm = CGAffineTransform(a: v[0], b: v[1], c: v[2], d: v[3], tx: v[4], ty: v[5]).concatenating(w.ctm)
    }
    var resources: CGPDFDictionaryRef?
    CGPDFDictionaryGetDictionary(dict, "Resources", &resources)
    let inner = CGPDFContentStreamCreateWithStream(st, resources ?? dict, content)
    let scanner = CGPDFScannerCreate(inner, table, info)
    w.depth += 1
    CGPDFScannerScan(scanner)
    w.depth -= 1
    CGPDFScannerRelease(scanner)
    CGPDFContentStreamRelease(inner)
    w.ctm = saved
    w.stack = savedStack
  }
}

func r(_ v: CGFloat) -> Double { (Double(v) * 100).rounded() / 100 }
var pages: [[String: Any]] = []
for i in 0..<doc.pageCount {
  guard let page = doc.page(at: i) else { continue }
  let box = page.bounds(for: .mediaBox)
  func place(_ b: CGRect) -> [String: Any] { ["x": r(b.minX - box.minX), "y": r(box.maxY - b.maxY), "w": r(b.width), "h": r(b.height)] }
  var lines: [[String: Any]] = []
  if let all = page.selection(for: box) {
    for line in all.selectionsByLine() {
      let text = (line.string ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      if text.isEmpty { continue }
      lines.append(place(line.bounds(for: page)).merging(["text": text]) { a, _ in a })
    }
  }
  let w = Walk()
  if let ref = page.pageRef {
    let content = CGPDFContentStreamCreateWithPage(ref)
    let scanner = CGPDFScannerCreate(content, table, Unmanaged.passUnretained(w).toOpaque())
    CGPDFScannerScan(scanner)
    CGPDFScannerRelease(scanner)
    CGPDFContentStreamRelease(content)
  }
  let images = w.found.map { f in place(f.rect).merging(["name": f.name, "pw": f.pw, "ph": f.ph]) { a, _ in a } }
  let links = page.annotations.compactMap { a -> String? in a.url?.absoluteString ?? (a.action as? PDFActionURL)?.url?.absoluteString }
  let (pw, ph) = (Int(box.width.rounded(.up)), Int(box.height.rounded(.up)))
  var pixels = [UInt8](repeating: 255, count: pw * ph * 4)
  pixels.withUnsafeMutableBytes { raw in
    let ctx = CGContext(data: raw.baseAddress, width: pw, height: ph, bitsPerComponent: 8, bytesPerRow: pw * 4, space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
    ctx.translateBy(x: -box.minX, y: -box.minY)
    page.draw(with: .mediaBox, to: ctx)
  }
  var dark = 0
  for p in stride(from: 0, to: pixels.count, by: 4) where Int(pixels[p]) + Int(pixels[p + 1]) + Int(pixels[p + 2]) < 255 { dark += 1 }
  pages.append([
    "width": r(box.width), "height": r(box.height), "text": page.string ?? "", "lines": lines, "images": images, "links": links,
    "render": SHA256.hash(data: Data(pixels)).map { String(format: "%02x", $0) }.joined(),
    "corner": [Int(pixels[0]), Int(pixels[1]), Int(pixels[2])], "ink": Double(dark) / Double(pw * ph),
  ])
}
let title = doc.documentAttributes?[PDFDocumentAttribute.titleAttribute] as? String
let out: [String: Any] = ["title": title ?? NSNull(), "pages": pages]
FileHandle.standardOutput.write(try! JSONSerialization.data(withJSONObject: out, options: [.sortedKeys]))
