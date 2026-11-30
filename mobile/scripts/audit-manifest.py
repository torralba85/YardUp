from pathlib import Path
import sys
import xml.etree.ElementTree as ET

ANDROID = "{http://schemas.android.com/apk/res/android}"
EXPECTED = {
    "android.permission.INTERNET",
    "android.permission.ACCESS_NETWORK_STATE",
    "com.android.vending.BILLING",
}
# AndroidX uses an app-scoped signature permission for private broadcast receivers.
PRIVATE_RECEIVER = "com.lotfoundry.app.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"


def audit(file_name: str) -> None:
    manifest = ET.parse(Path(file_name)).getroot()
    if manifest.get("package") != "com.lotfoundry.app":
        raise SystemExit("Unexpected Android application ID")
    uses_sdk = manifest.find("uses-sdk")
    if uses_sdk is None or (
        uses_sdk.get(ANDROID + "minSdkVersion"),
        uses_sdk.get(ANDROID + "targetSdkVersion"),
    ) != ("24", "36"):
        raise SystemExit("Unexpected native Android minimum or target SDK")
    permissions = {
        node.get(ANDROID + "name")
        for node in manifest
        if node.tag.startswith("uses-permission")
    }
    if PRIVATE_RECEIVER in permissions:
        declared_private = any(
            node.get(ANDROID + "name") == PRIVATE_RECEIVER
            and node.get(ANDROID + "protectionLevel") in {"signature", "0x2", "0x00000002", "2"}
            for node in manifest.findall("permission")
        )
        if not declared_private:
            raise SystemExit("AndroidX private receiver permission is missing its signature protection")
        permissions.remove(PRIVATE_RECEIVER)
    if permissions != EXPECTED:
        raise SystemExit(f"Android permission inventory differs from expected: {sorted(permissions)}")
    if any(
        node.get(ANDROID + "name") == "android.intent.category.BROWSABLE"
        for node in manifest.findall(".//intent-filter/category")
    ):
        raise SystemExit("A browsable intent filter is present in the native v1 manifest")
    print("Verified the native release application ID, target SDK, permissions and intent filters.")


if __name__ == "__main__":
    audit(sys.argv[1])
