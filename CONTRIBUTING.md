# Contributing

Thanks for helping! The most valuable contribution is a **monitor compatibility report** (issue template "Monitor compatibility report"): which monitor, which input values.

For code changes:

1. Open an issue first for larger changes, so we can agree on the direction.
2. Fork, create a branch, change, then `npm install`, `npm run build`, `npm test`.
3. Open a pull request. CI runs the tests on Linux and Windows; CodeQL and a dependency check run too. Pull requests get labels automatically, by the files they touch.

Texts exist in English and German (`en.json`, `de.json`, `README.md`, `README.de.md`). If you only write one language, say so in the pull request and the other one will be added.

Dependencies are updated by Dependabot; its pull requests go through the same checks.

Everything you contribute is released under the MIT licence of this project.
