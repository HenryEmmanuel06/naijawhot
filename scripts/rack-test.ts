import { chromium } from "playwright";

const BASE = process.env.BASE ?? "http://localhost:3001";

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 900, height: 1000 }, hasTouch: true });
  page.on("console", (m) => m.type() === "error" && console.log("page error:", m.text()));
  await page.goto(`${BASE}/words/computer`, { waitUntil: "networkidle" });

  await page.getByText("Start").click();
  await page.waitForTimeout(2500);

  // Rack tiles live inside the container styled with the #6b4423 class.
  const rackLetters = () =>
    page.$$eval("div.bg-\\[\\#6b4423\\] button[aria-label]", (els) => els.map((e) => e.getAttribute("aria-label")));
  const rackBtn = (i: number) => page.locator("div.bg-\\[\\#6b4423\\] button[aria-label]").nth(i);

  let before = await rackLetters();
  console.log("rack before:", before.join(" "));
  if (before.length < 3) {
    console.log("not enough tiles");
    await browser.close();
    return;
  }

  // Test 1: tap tile 0 then tile 2 -> swap
  await rackBtn(0).click();
  await page.waitForTimeout(150);
  await rackBtn(2).click();
  await page.waitForTimeout(250);
  const after1 = await rackLetters();
  console.log("after tap-swap:", after1.join(" "));
  // True swap: positions 0 and 2 exchange tiles.
  console.log("tap-swap works:", after1[0] === before[2] && after1[1] === before[1] && after1[2] === before[0]);

  // Test 2: drag tile 0 onto the last tile (desktop HTML5 path)
  before = after1;
  const src = rackBtn(0);
  const dst = rackBtn(before.length - 1);
  const sbox = (await src.boundingBox())!;
  const dbox = (await dst.boundingBox())!;
  await page.mouse.move(sbox.x + sbox.width / 2, sbox.y + sbox.height / 2);
  await page.mouse.down();
  await page.mouse.move(dbox.x + dbox.width / 2, dbox.y + dbox.height / 2, { steps: 10 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  const after2 = await rackLetters();
  console.log("after mouse drag:", after2.join(" "));
  // Insert-before semantics: tile lands just before the drop target.
  console.log("mouse-drag works:", after2[after2.length - 2] === before[0]);

  console.log("\nDONE");
  await browser.close();
}
main().catch((e) => {
  console.error("FAILED:", e.message ?? e);
  process.exit(1);
});

export {};

