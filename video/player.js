const captions = [[0.0, 4.42, "What can you check before paying an invoice?"], [4.5, 9.42, "A freelancer sends a client an AnomaPay address with an invoice for one USDC."], [9.5, 14.62, "The client needs to know whether the entire address survived the copy and paste."], [14.7, 19.92, "Remove the last three characters. The decoded address is now two bytes short."], [20.0, 24.92, "The browser flags the incomplete address. Ask the freelancer for the original."], [25.0, 31.42, "Restore it. The length and checksum match. Confirm the recipient's identity separately."], [31.5, 35.02, "Open the saved results from Anoma SDK 2.0.1."], [35.1, 39.92, "The SDK validated a sample Pay Address and recovered an encrypted intent locally."], [40.0, 45.42, "The SDK prepared two mint resources. We simulated the shielded pool in memory."], [45.5, 50.72, "No proof job or payment was sent. Let's check what the receipt actually proves."], [50.8, 55.92, "The browser hashes the saved clearing record and compares it with two receipt fields."], [56.0, 59.02, "What if someone changes the recorded amount?"], [59.1, 63.92, "Add one base unit. Only the last digit changes."], [64.0, 69.52, "The new hash differs from the stored one. The check fails."], [69.6, 74.82, "Reset the amount. The match returns."], [74.9, 79.92, "This page checks one digest. The local app runs 25 checks on each sample receipt."], [80.0, 83.92, "Even a perfect match cannot establish settlement."], [84.0, 89.62, "A separate NEAR example shows an expired public estimate for a 100 USDT swap."], [89.7, 95.92, "Choose Confidential. The provider required sign-in and returned HTTP 401 without a quote."], [96.0, 102.42, "The provider still saw the route, amount and sample addresses. We stopped there."], [102.5, 108.32, "Back to the AnomaPay invoice. The receipt describes a simulated transfer."], [108.4, 115.32, "The invoice stays on HOLD until there is independent evidence of payment."], [115.4, 119.92, "Try the address and receipt checks without a wallet."]];
'use strict';
const video = document.querySelector('video');
const launch = document.querySelector('.launch');
const chapters = [...document.querySelectorAll('[data-start]')];
const nav = document.querySelector('.outline');
const reading = document.querySelector('.reading');
function update() {
  const line = captions.find(([a,b]) => video.currentTime >= a && video.currentTime < b);
  reading.hidden = video.currentTime === 0 || video.ended;
  if (line && reading.textContent !== line[2]) reading.textContent = line[2];
  const playing = chapters.filter(b => Number(b.dataset.start) <= video.currentTime).at(-1);
  for (const b of chapters) {
    if (playing === b) b.setAttribute('aria-current','time');
    else b.removeAttribute('aria-current');
  }
}
function start(time) {
  if (typeof time === 'number') video.currentTime = time;
  video.play().catch(() => { launch.hidden = true; });
}
launch.addEventListener('click', () => {
  start(video.ended ? 0 : undefined);
  video.focus({preventScroll:true});
});
video.addEventListener('play', () => { launch.hidden = true; });
video.addEventListener('ended', () => { launch.hidden = false; });
video.addEventListener('error', () => { launch.hidden = true; });
for (const button of chapters) button.addEventListener('click', () => {
  start(Number(button.dataset.start));
  if (video.getBoundingClientRect().top < 0) video.scrollIntoView({block:'center'});
});
video.addEventListener('timeupdate', update);
video.addEventListener('seeked', update);
update();
nav.hidden = false;
launch.hidden = !!video.error || !video.paused;
