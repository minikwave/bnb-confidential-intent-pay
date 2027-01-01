const captions = [[0, 6.92, "A client sends a receipt for 1 USDC. Can a freelancer safely hand over the work?"], [7, 11.92, "First, check the AnomaPay address. The sample contains all 135 bytes."], [12, 13.92, "Remove three characters."], [14, 19.92, "Only 133 bytes remain. Stop here and ask for the full address."], [20, 21.92, "Restore the sample."], [22, 26.92, "The checksum passes. Confirm the recipient separately."], [27, 30.92, "Open the saved SDK checks."], [31, 37.92, "Anoma SDK 2.0.1 created a disposable address and recovered an encrypted sample intent locally."], [38, 43.92, "The SDK prepared two mint resources in memory. No proof or transfer was sent."], [44, 48.92, "Now compare the original unsigned receipt with the invoice amount on BNB Smart Chain."], [49, 53.92, "The browser computes the same SHA-256 digest as the one in the saved receipt."], [54, 55.92, "Add one base unit."], [56, 60.92, "That tiny edit changes the digest. The receipt fails the check."], [61, 62.92, "Reset the amount."], [63, 67.92, "The digests match again. Payment is still unconfirmed."], [68, 71.92, "Now replay two live NEAR 1Click quote tests."], [72, 73.92, "Start with user login alone."], [74, 78.92, "Both logins succeeded. Both Basic quote requests returned HTTP 401."], [79, 80.92, "Use the partner key alone."], [81, 86.92, "Basic returned HTTP 201 in 816 ms for a dry quote of 1 USDC from BSC to Arbitrum."], [87, 91.92, "The estimate was 0.994398 USDC. The minimum was 0.984454 USDC."], [92, 93.92, "Switch to Advanced."], [94, 99.92, "Advanced returned HTTP 201 in 640 ms with the same estimate and minimum."], [100, 104.92, "Both quotes passed 25 local checks each. Neither yielded a deposit address."], [105, 106.92, "Open the BSC testnet replay."], [107, 111.92, "We deployed AnomaHoldVerifier at block 151,733,624. The sample digest matches."], [112, 113.92, "Add one base unit."], [114, 116.92, "The changed digest fails. Both results say HOLD."], [117, 119.92, "Wait for payment before releasing the work."]];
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
function cueFromLink() {
  if (location.hash !== '#testnet' || video.readyState < 1) return;
  video.currentTime = 105;
  if (!video.ended) launch.hidden = !video.paused;
  update();
}
video.addEventListener('loadedmetadata', cueFromLink, {once:true});
window.addEventListener('hashchange', cueFromLink);
cueFromLink();
update();
nav.hidden = false;
launch.hidden = !!video.error || !video.paused;
