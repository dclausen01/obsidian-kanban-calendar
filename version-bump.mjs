/**
 * Keeps manifest.json and versions.json in step with package.json.
 *
 * Run by `npm version`, which has already written the new number into
 * package.json by the time this executes.
 */
import { readFileSync, writeFileSync } from 'fs';

const targetVersion = process.env.npm_package_version;
if (!targetVersion) {
	console.error('npm_package_version is not set — run this through `npm version`.');
	process.exit(1);
}

const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'));
const { minAppVersion } = manifest;
manifest.version = targetVersion;
writeFileSync('manifest.json', `${JSON.stringify(manifest, null, '\t')}\n`);

const versions = JSON.parse(readFileSync('versions.json', 'utf8'));
versions[targetVersion] = minAppVersion;
writeFileSync('versions.json', `${JSON.stringify(versions, null, '\t')}\n`);

console.log(`Set version ${targetVersion} (requires Obsidian ${minAppVersion}).`);
