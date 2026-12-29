// Slice EX-P (docs/contracts/android-export.md §3; FR-EXP-02 AC-18): writes a print adapter's document into a file, without
// the print dialog. In the package `android.print`, as the two callbacks' constructors are visible only there.
package android.print;

import android.os.Bundle;
import android.os.CancellationSignal;
import android.os.ParcelFileDescriptor;

public final class PdfFile {
    public interface Done {
        /** `error` is null once the whole document is written. */
        void done(String error);
    }

    private PdfFile() {}

    /** On the main thread; `done` is called there, once. */
    public static void write(final PrintDocumentAdapter adapter, final PrintAttributes attributes, final ParcelFileDescriptor to, final CancellationSignal cancel, final Done done) {
        adapter.onStart();
        adapter.onLayout(null, attributes, cancel, new PrintDocumentAdapter.LayoutResultCallback() {
            @Override
            public void onLayoutFinished(PrintDocumentInfo info, boolean changed) {
                adapter.onWrite(new PageRange[] {PageRange.ALL_PAGES}, to, cancel, new PrintDocumentAdapter.WriteResultCallback() {
                    @Override
                    public void onWriteFinished(PageRange[] pages) {
                        end(pages == null || pages.length == 0 ? "no pages" : null);
                    }

                    @Override
                    public void onWriteFailed(CharSequence error) {
                        end("write failed: " + error);
                    }

                    @Override
                    public void onWriteCancelled() {
                        end("cancelled");
                    }
                });
            }

            @Override
            public void onLayoutFailed(CharSequence error) {
                end("layout failed: " + error);
            }

            @Override
            public void onLayoutCancelled() {
                end("cancelled");
            }

            private void end(String error) {
                adapter.onFinish();
                done.done(error);
            }
        }, new Bundle());
    }
}
