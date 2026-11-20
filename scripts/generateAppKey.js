const dotenv = require("dotenv");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const flavor = process.argv[2];

if (!flavor) {
    console.log("Usage:");
    console.log("node generateAppKey.js sanjay");
    console.log("node generateAppKey.js radhamohan");
    process.exit(1);
}

dotenv.config({
    path: `.env.${flavor}`,
});

const {
    ORDER_ID,
    ORDER_DATE,
    APP_NAME,
} = process.env;

// Debug logs
console.log("ORDER_ID:", ORDER_ID);
console.log("ORDER_DATE:", ORDER_DATE);
console.log("APP_NAME:", APP_NAME);

// ✅ Same raw string as backend
const rawKey = `${ORDER_ID}|${ORDER_DATE}|${APP_NAME}`;

console.log("RAW KEY:", rawKey);

// ✅ Same SHA-256 hash
const appKey = crypto
    .createHash("sha256")
    .update(rawKey)
    .digest("hex");

console.log("GENERATED APP KEY:", appKey);

const assetsDir = path.join(
    __dirname,
    "..",
    "android",
    "app",
    "src",
    flavor,
    "assets"
);

if (!fs.existsSync(assetsDir)) {
    fs.mkdirSync(assetsDir, { recursive: true });
}

fs.writeFileSync(
    path.join(assetsDir, "app_key.txt"),
    appKey
);

console.log("Generated App Key");
console.log(appKey);
console.log("Saved to:");
console.log(path.join(assetsDir, "app_key.txt"));