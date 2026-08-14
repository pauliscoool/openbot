# Releases

Installer binaries (`release/OpenBot-Setup-*.exe`, macOS DMG, Linux AppImage/deb) are **not** committed to git (`release/` is gitignored).

Publish them with GitHub Releases, for example:

```bash
gh release create v0.1.0 release/OpenBot-Setup-0.1.0.exe \
  --title "OpenBot 0.1.0" \
  --notes "Windows installer. See README for install steps."
```

Maintainers build with `pnpm dist:win` / `pnpm dist:mac` / `pnpm dist:linux` on the target OS when possible.
