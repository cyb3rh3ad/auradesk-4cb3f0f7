import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const IOS_ORIENTATIONS = [
  "UIInterfaceOrientationPortrait",
  "UIInterfaceOrientationPortraitUpsideDown",
  "UIInterfaceOrientationLandscapeLeft",
  "UIInterfaceOrientationLandscapeRight",
];

export function enableAndroidRotation(manifest) {
  const activityPattern = /<activity\b[^>]*android:name="\.MainActivity"[^>]*>/;
  const activity = manifest.match(activityPattern)?.[0];
  if (!activity) throw new Error("Could not find MainActivity in AndroidManifest.xml");

  const updatedActivity = activity
    .replace(/\sandroid:screenOrientation="[^"]*"/, "")
    .replace(/>$/, ' android:screenOrientation="fullUser">');

  return manifest.replace(activity, updatedActivity);
}

function orientationBlock(key) {
  return `<key>${key}</key>\n\t<array>\n${IOS_ORIENTATIONS.map((orientation) => `\t\t<string>${orientation}</string>`).join("\n")}\n\t</array>`;
}

function setPlistOrientationArray(plist, key) {
  const pattern = new RegExp(`<key>${key}</key>\\s*<array>[\\s\\S]*?<\\/array>`);
  const block = orientationBlock(key);
  if (pattern.test(plist)) return plist.replace(pattern, block);
  return plist.replace(/\s*<\/dict>\s*<\/plist>/, `\n\t${block}\n</dict>\n</plist>`);
}

export function enableIosRotation(plist) {
  let updated = setPlistOrientationArray(plist, "UISupportedInterfaceOrientations");
  updated = setPlistOrientationArray(updated, "UISupportedInterfaceOrientations~ipad");
  return updated;
}

function configureProject(root) {
  const androidManifest = join(root, "android/app/src/main/AndroidManifest.xml");
  if (existsSync(androidManifest)) {
    writeFileSync(androidManifest, enableAndroidRotation(readFileSync(androidManifest, "utf8")));
    console.log("Android rotation enabled: portrait and landscape (fullUser).");
  }

  const iosPlist = join(root, "ios/App/App/Info.plist");
  if (existsSync(iosPlist)) {
    writeFileSync(iosPlist, enableIosRotation(readFileSync(iosPlist, "utf8")));
    console.log("iPhone and iPad rotation enabled: portrait and landscape.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  configureProject(process.argv[2] || process.cwd());
}
