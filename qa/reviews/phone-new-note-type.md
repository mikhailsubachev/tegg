# QA review: `New` on the phone opens the default type (D-3605)

Branch `claude/project-thread-kb6s50`, 2026-12-30. FR-VLT-05 AC-16, AC-17, AC-19.

**Red tests** (`test-reviewer`): fix first, five timing fixes in the tests; all made before the red commit.

**Change** (`qa-reviewer`): not ready at first. Found and fixed:
- the new criterion's number AC-18 was taken → AC-19;
- a title carried over a change of type was lost on leaving (T1) → saved on leaving; test `…_leaving_after_a_change_of_type_saves_the_title`;
- a type could be chosen while the first write was on its way → the sheet doesn't open or chooses nothing; test `…_no_choice_while_the_first_write_is_on_its_way`;
- a sync run saved a title still being typed → it leaves such a draft alone; test `…_a_sync_run_leaves_a_typed_title_alone`;
- a late `New` over newer navigation, stale read-ahead types, a type that can't be read, the caret after a change in place, documents that named the old behaviour.

**Runs in the cloud:** phone-webkit 510 passed, 3 failed by timing (graph and property tests, each passed twice alone); desktop new-object and capture tests 79 passed; unit tests 932 passed, 9 fail on `main` too. Not run: the full gate, Chromium, the real-app (LA) tests.
