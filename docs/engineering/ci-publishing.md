# CI progress and publishing

## Active policy

CI uses one concurrency group per Git ref, `ci-${{ github.ref }}`, with
`cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}`. GitHub's default single pending slot is intentional:

| Event | Running work | Pending work |
| --- | --- | --- |
| Another push to main | Finishes, including deployment, live smoke and health reporting | Replaced by the latest run arriving in this group |
| Another update to the same PR | Superseded run is cancelled | Latest update remains |
| Update to another PR | Independent group (`refs/pull/<number>/merge`) | Independent pending slot |
| Manual CI on main | Same policy and group as pushes to main | Coalesces with main pushes |
| Manual CI on another branch | Superseded run on that branch is cancelled | Latest run remains |

For example: main A is running; B arrives and waits; C arrives and replaces pending B. A can validate and deploy
its own tested artifact, then C can run. Continuous pushes cannot cancel A before it finishes. This is not a FIFO
backlog of all intermediate commits. GitHub does not guarantee dispatch ordering: "latest" here means the latest
run entering the pending slot, not an ancestry guarantee for reruns or delayed events.

The workflow-level group covers the whole run, not only validation. Its required jobs, job conditions, permissions,
and deployment gates are unchanged: main deployment needs `check`, `determinism`, `art`, `web`, and `browser`;
the browser gate includes the browser tools, WebKit matrix and co-op matrix. Deployment downloads
`crabscape-web-${{ github.sha }}` from the same run that tested it. It does not rebuild, select "latest green", or
promote a PR's synthetic merge artifact. There is no requirement that this tested SHA still be the current main tip.

The policy follows [GitHub's concurrency semantics](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/control-workflow-concurrency):
one running and one pending by default, pending replacement, and conditional cancellation. Do not set `queue: max`
on validation: processing every main revision would restore a growing backlog.

## Publication transaction lock

Main, PR/branch previews, and closed-PR cleanup all use the same job-level `pages` concurrency group with
`cancel-in-progress: false` and `queue: max`. The lock covers the store mutation, fresh snapshot, upload, and
completed Pages deployment. Builds and validation remain outside the lock. A preview can no longer deploy a
snapshot captured before a main publication that already finished. Distinct cleanup jobs remain pending instead
of replacing one another or a waiting main deployment. Only short publication transactions queue; main validation
still coalesces intermediate commits as above.

Each writer uploads and selects `github-pages-${{ github.job }}-${{ github.run_attempt }}`. A retried job keeps
the earlier attempt's artifact, so the default shared name makes deploy-pages reject two matching artifacts.
Job/attempt names select the new snapshot without deleting previous evidence. This changes no validation gate
or publication permissions. The local integration test checks that all three writers use matching names.
All three explicitly use the action's supported maximum, a ten-minute synchronization window. Larger values
are capped at 600,000 milliseconds. A valid 201 MB snapshot once timed out in `syncing_files`; a subsequent
publication completed in 55 seconds. Check the failed deployment's outcome before a fresh attempt. This
changes no game/browser test deadline, required check or permission.

Before replacing the main root, the store checks the artifact's `pkg/commit.txt` against the tested `GITHUB_SHA`
and requires the stored production commit to be its ancestor (or equal). An old/divergent/unverifiable rerun keeps
the existing root. A tested intermediate commit can still advance production even when the branch tip is newer.
The full-history main checkout supplies ancestry; previews and cleanup preserve the root.

`bash tools/test-previews.sh` exercises the real local Git store: interleaved main/preview/cleanup, two distinct
cleanups, old-main reruns, repeated publication and mismatched artifact identity. CI runs it with the normal check
job. GitHub scheduling itself is verified after merge; local tests do not simulate GitHub's concurrency service.

This is a targeted mitigation for competing Pages deployments, not the complete protected publisher below.
GitHub's queue is bounded at 100 pending jobs. Workflow cancellation still cancels superseded preview work (the
Pages action requests cancellation of any active deployment). A killed runner, API failure, or cancellation after
a store write can require a later successful publication to expose that write. There is no durable reconciliation
or claim of exactly-once publication. PR close/reopen ordering and privilege isolation remain follow-up work.

## Temporarily pausing playable previews

Repository Actions variable `CRABSCAPE_PAUSE_PLAYABLE_PREVIEWS=true` pauses PR and branch
preview publication. Main still runs the same checks and deploys the live site, but its
uploaded snapshot excludes preview routes and displays a pause notice at `/builds/`.
Preview builds remain in the store; ordinary closed-PR cleanup still runs there. Clear the
variable only after a full snapshot fits the Pages budget, then run the main workflow to
republish the preview routes. The production-only upload fails before publication if
its files exceed 950 MB.

## Standalone King DDD

The standalone app and the in-game King worker share the canonical site-root
`/king-ddd/` model assets. To publish a standalone update, create the versioned release and
change the constants in `tools/install-king-ddd.py` on a pull request. Documentation may accompany it.
The required check downloads the archive, verifies the complete tree, and checks the eight weight
parts read by the castle worker. The standalone path skips the game build, Rust checks, bridge and
browser suites. Changes to the castle, workers, native assets or shared workflows still run their
usual checks. Mixed updates have to pass the checks for every selected component.

On main, the existing Pages job uses the same lock and lease to install the verified release into
a fresh copy of the published site. It requires an existing game root and preserves the game files,
`pkg/commit.txt`, bridge and previews. The store records `builds/king-ddd-commit.txt` separately so
a stale standalone or game publish cannot undo a more recent King DDD release. Full game builds
also install the pinned bundle. A bridge build or preview cannot replace the standalone directory.
Pages still uploads a complete site snapshot.

To republish the current main pin after an interrupted deployment, use
`gh workflow run ci.yml --ref main -f king_ddd_only=true`. This accepts no alternate URL or build.
An ordinary manual run still checks all components.

The [Brushwork release](https://github.com/StevenKauwe/crabscape/releases/tag/king-ddd-brushwork-20261212-2)
supplies the 143 static files below `king-ddd/`. Its GridCraft engine, model weights, samples and licence
files match the previous release byte for byte. The standalone app uses a new module directory to
avoid mixing cached JavaScript from the previous UI with the updated workbook. The public field journal
reuses the game paintings. Projects are saved locally in the browser's IndexedDB.

To check a download before publishing, run the installer against a temporary site.

```sh
site="$(mktemp -d)"
python3 tools/install-king-ddd.py "$site"
python3 -m http.server --bind 127.0.0.1 --directory "$site" 8790
```

Open [King DDD](http://127.0.0.1:8790/king-ddd/). The page's `king-ddd-release` meta tag identifies
the release. Check the sample workbook, local model training, the champion’s Winning gear, Model performance and the field journal.
For offline verification pass `--archive ./king-ddd-brushwork-20261212-2.tar.gz` to the installer.
It checks both the compressed bytes and the complete file manifest before swapping directories.
A missing or mismatched asset aborts the transaction.

For rollback, restore just the release constants in the installer from commit `eda59937` through the normal pull request
and main publishing workflow. Keep the [first Brushwork release](https://github.com/StevenKauwe/crabscape/releases/tag/king-ddd-brushwork-20261212)
available. The [original arena](https://github.com/StevenKauwe/crabscape/releases/tag/king-ddd-e78b3ef)
is also retained under its previous tag.

## Protected publisher follow-up (not implemented)

All three existing writers now share the transaction lock above. The live checks still do not assert the exact
deployed commit, and the current PR preview job retains its existing trust boundary.

Adding the same default concurrency group to all three writers is insufficient: a pending cleanup for PR 1 could
be replaced by a preview for PR 2. Moving publication to `workflow_run` also grants a new privilege boundary and must
not execute scripts or downloaded tools from an untrusted triggering revision.

Implement the following together in a separate publisher change:

1. **Separate validation from publication.** CI has read permissions and uploads immutable web bytes plus a build
   manifest. A protected default-branch workflow uses trusted publisher code, a restricted environment and minimal
   job permissions, with a verified policy binding the allowed publisher identity. Remove the old main, preview
   and cleanup publishing paths in the same cutover, leaving one writer.
   Preserve required check names and dependencies. PR validation must never gain publication credentials.
2. **Bind requests to verified source runs.** For a completed CI event, query the triggering run by ID and verify
   repository ID, workflow ID/path, event, branch, conclusion, run attempt and source commit. Download the artifact
   by that run and artifact ID; validate its digest and manifest against API metadata. For main accept only a green
   main push or explicitly supported main manual run, with every required gate successful. Record the source SHA,
   run ID, attempt and artifact identity. For PRs distinguish the PR head SHA from the checked-out synthetic merge
   SHA and bind both to the actual source run and current open PR. PR bytes may only enter that PR's folder. Do not
   infer the triggering build from the publisher's `github.sha`, and never promote synthetic PR artifacts to main.
3. **Keep durable desired state for every destination.** Use a protected append-only request journal, keyed by
   main/PR/branch destination and source identity, including a tombstone for a closed PR. Authenticate requests from
   GitHub metadata, not arbitrary artifact fields. Record each request before requesting a publishing lock; journal
   writes use compare-and-swap retries and do not share a coalescing concurrency group. Duplicate events are
   idempotent. A later reconciliation pass must see every distinct destination even if its original wake-up was
   replaced, failed, or arrived during publication. Add a scheduled recovery sweep and a visible pending/error
   summary; retain requests until their committed state is verified live. GitHub's optional `queue: max` is bounded
   (100 pending), so by itself it is not a lossless journal.
4. **Reconcile inside one publication lock.** Once holding `pages`, read the journal and latest store, validate live
   PR state again, and apply all outstanding destinations. A close tombstone wins over an older preview completion;
   reopen requires a newly validated build. For main, accept a candidate only if it equals or descends from the
   recorded production SHA; reject an older or divergent rerun. A newer main tip does not disqualify a tested
   intermediate commit. Distinct previews survive each other's updates and cleanup only removes its own folder.
   Assemble the snapshot inside this lock, deploy that snapshot, and keep the lock through identity verification
   and acknowledgement. A request arriving after the snapshot stays pending for the next sweep.
5. **Treat artifacts as data.** Never run artifact scripts, binaries, build hooks or PR checkout code with write
   credentials. Validate file types, paths, symlinks and size before extraction into a staging directory. Use trusted
   code to build the index and validate identities. Run browser tests in a separate unprivileged job, never in the
   publisher with credentials; do not run downloaded PR browser-test tools in the privileged workflow. Preview
   pages execute in visitors' browsers: account for the existing same-origin Pages trust boundary in the design.
6. **Verify the bytes that went live.** Publish a trusted manifest for the snapshot and each build, binding the
   deployment to its commit, run, attempt and artifact digest. Fetch that manifest and `pkg/commit.txt` with cache
   busting and a bounded propagation wait before acknowledging requests. A marker proves the served metadata;
   also compare fetched web/Wasm bytes to the artifact digests where feasible to prove the served build itself.
   The protected publisher can read static
   identity files without executing website code. Keep functional browser smoke unprivileged and bind its expected
   identity to the publication receipt. If another publication replaces it before a live test, report it as
   superseded rather than claim the old run was verified. Carry that receipt into `coop.yml` instead of assuming
   any successful CI run describes the current live site. Attribute failures and health reporting to that receipt.

## Acceptance evidence

For the cancellation change, lint the workflow and confirm its change-selection flags still enable all heavy jobs.
Inspect the exact PR head's CI results; PR CI cannot prove main scheduling. After this change is merged through the
normal process, observe main A running while B and C arrive: A must finish, pending B must be replaced, and C must
run next if nothing newer arrives. Observe a second update to one PR cancelling its first run while another PR
continues independently. Do not create production pushes merely to exercise these cases.

Before replacing the publisher, add deterministic Rust or shell integration tests with a local store and a fake
GitHub/Pages interface. Cover A/B/C main arrivals, old-main reruns after a newer deploy, preview plus main plus
cleanup in either order, two different PR cleanups, close during a preview build, reopen, duplicate events, failed
deployment recovery, journal writes during snapshot assembly, and bursts beyond 100 requests. Reject wrong
repository/workflow/event/run/attempt/artifact identities, missing or unsuccessful required gates, archive traversal,
symlinks, and PR-to-main promotion. Make a delayed old snapshot unable to overwrite a newer published snapshot;
verify stale live manifests fail identity verification. Test browser smoke with no publication credentials.

Do not claim the shared publisher is complete until these tests and an isolated deployment exercise pass. The
one-line CI cancellation fix deliberately leaves that cutover for its own review and validation.
