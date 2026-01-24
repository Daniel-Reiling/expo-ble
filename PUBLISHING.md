# Publishing Guide for expo-ble

This guide provides detailed instructions for maintainers publishing new versions of `expo-ble` to npm.

## Pre-Publishing Checklist

Before publishing a new version, ensure all of the following are complete:

### 1. Code Quality

- [ ] All tests pass: `npm run test`
- [ ] No linting errors: `npm run lint`
- [ ] Code builds successfully: `npm run build:prod`
- [ ] Example app works on iOS: `cd example && npm run ios`
- [ ] Example app works on Android: `cd example && npm run android`

### 2. Documentation

- [ ] README.md is up to date with new features
- [ ] API documentation reflects any API changes
- [ ] CHANGELOG.md is updated (if you maintain one)
- [ ] Code comments are clear and accurate
- [ ] TypeScript types are properly exported

### 3. Version Control

- [ ] All changes are committed to git
- [ ] Working directory is clean: `git status`
- [ ] You're on the correct branch (typically `main`)
- [ ] Branch is up to date with remote: `git pull`

### 4. Dependencies

- [ ] Dependencies are up to date (or intentionally pinned)
- [ ] No security vulnerabilities: `npm audit`
- [ ] Peer dependencies are correctly specified

## Publishing Process

### Step 1: Clean Build Environment

```bash
# Clean all build artifacts
npm run clean

# Verify build directory is removed
ls -la build/  # Should not exist

# Clean node_modules (optional but recommended)
rm -rf node_modules
npm install
```

### Step 2: Run Quality Checks

```bash
# Run tests
npm run test

# Run linter
npm run lint

# Fix any issues before proceeding
```

### Step 3: Production Build

```bash
# Build for production (one-time, no watch)
npm run build:prod
```

**Important:** Do NOT use `npm run build` before publishing, as it enters watch mode and never completes.

Verify the build:
```bash
# Check that build directory exists and contains compiled files
ls -la build/

# Verify types are generated
ls -la build/*.d.ts

# Verify plugin is built
ls -la plugin/build/
```

### Step 4: Version Bump

Choose the appropriate version bump based on semantic versioning:

- **Patch** (0.1.0 → 0.1.1): Bug fixes, minor changes
  ```bash
  npm version patch
  ```

- **Minor** (0.1.0 → 0.2.0): New features, backward compatible
  ```bash
  npm version minor
  ```

- **Major** (0.1.0 → 1.0.0): Breaking changes
  ```bash
  npm version major
  ```

This command will:
- Update version in `package.json`
- Update version in `package-lock.json`
- Create a git commit with the version change
- Create a git tag (e.g., `v0.1.1`)

### Step 5: Review Package Contents

Before publishing, review what will be included in the package:

```bash
# Dry-run to see what will be published
npm pack --dry-run

# Or create an actual tarball to inspect
npm pack
tar -tzf expo-ble-*.tgz
rm expo-ble-*.tgz  # Clean up after inspection
```

Verify that:
- `/build/` directory is included
- `/plugin/build/` directory is included
- `/ios/` and `/android/` native code is included
- `/example/` directory is NOT included
- `/node_modules/` is NOT included
- Test files are NOT included

### Step 6: Publish to npm

```bash
# Ensure you're logged in to npm
npm whoami

# If not logged in:
npm login

# Publish the package
npm publish
```

For first-time publishing or if the package is scoped, you may need:
```bash
npm publish --access public
```

### Step 7: Push Git Changes

```bash
# Push the version commit and tag
git push origin main
git push origin --tags

# Or in one command:
git push origin main --tags
```

### Step 8: Verify Publication

1. **Check npm registry:**
   - Visit: https://www.npmjs.com/package/expo-ble
   - Verify the new version appears
   - Check that the package size is reasonable

2. **Test installation in a new project:**
   ```bash
   # In a temporary directory
   mkdir test-install && cd test-install
   npx create-expo-app@latest test-app
   cd test-app
   npx expo install expo-ble

   # Verify it installed correctly
   cat package.json
   ```

3. **Test the installed package:**
   ```javascript
   // In test-app/App.js
   import bleManager from 'expo-ble';
   console.log(bleManager);
   ```

## Post-Publishing Tasks

After publishing, consider these follow-up tasks:

### 1. GitHub Release

Create a GitHub release for the new version:

1. Go to: https://github.com/Daniel-Reiling/expo-ble/releases
2. Click "Draft a new release"
3. Select the tag you just created (e.g., `v0.1.1`)
4. Write release notes highlighting:
   - New features
   - Bug fixes
   - Breaking changes (if any)
   - Migration guide (if needed)
5. Publish the release

### 2. Update Documentation

If you maintain external documentation:
- [ ] Update any hosted documentation
- [ ] Update examples or demos
- [ ] Notify community in discussions or social media

### 3. Notify Users

For major releases or important changes:
- [ ] Post in GitHub Discussions
- [ ] Update any related issues/PRs
- [ ] Consider announcing on social media

## Troubleshooting

### "npm ERR! 403 Forbidden"

You don't have publish rights to the package.
- Verify you're logged in: `npm whoami`
- Check package name in `package.json` is correct
- Ensure you have publish rights to this package

### "npm ERR! You cannot publish over the previously published versions"

You're trying to publish a version that already exists.
- Increment the version: `npm version patch`
- Or choose a different version number

### "prepublishOnly script failed"

The build failed during the prepublish hook.
- Run `npm run build:prod` manually to see the error
- Fix any build errors
- Try publishing again

### Build Directory Missing After Clean

This is expected! The build directory is created by `npm run build:prod`.
- Run `npm run clean` to remove old builds
- Run `npm run build:prod` to create new build
- Then proceed with publishing

## Version History Quick Reference

| Version | Date | Type | Description |
|---------|------|------|-------------|
| 0.1.0   | 2024-XX-XX | Initial | Initial release |

## Semantic Versioning Guidelines

Follow [Semantic Versioning 2.0.0](https://semver.org/):

**MAJOR** version (X.0.0):
- Breaking API changes
- Removed features
- Changed behavior that breaks existing code

**MINOR** version (0.X.0):
- New features (backward compatible)
- New API methods
- Deprecations (but not removals)

**PATCH** version (0.0.X):
- Bug fixes
- Performance improvements
- Documentation updates
- Internal refactoring (no API changes)

## Emergency Unpublish

Only use in case of critical security issues or major errors:

```bash
# Unpublish a specific version (within 72 hours of publishing)
npm unpublish expo-ble@0.1.1

# Deprecate a version (preferred over unpublish)
npm deprecate expo-ble@0.1.1 "Critical bug, use 0.1.2 instead"
```

**Note:** npm has strict rules about unpublishing. It's better to:
1. Publish a fixed version quickly
2. Deprecate the broken version
3. Notify users

## Automated Publishing (Future)

Consider setting up automated publishing with GitHub Actions:
- Trigger on git tags
- Run tests automatically
- Publish to npm if tests pass
- Create GitHub release automatically

This would replace the manual process above.
