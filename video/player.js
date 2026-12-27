const captions = [[0.0, 4.42, "A private invoice can still lead to a public quote."], [4.5, 9.22, "A client wants a private invoice. What can a quote provider still see?"], [9.3, 12.42, "Only one field differs between these NEAR requests."], [12.5, 17.82, "The first asked for a price to swap 100 USDT on BNB Smart Chain for USDC on Ethereum."], [17.9, 22.42, "HTTP 201 returned an estimate of 99.609804 USDC. That quote has expired."], [22.5, 25.52, "Switch to Confidential. The price disappears."], [25.6, 28.92, "HTTP 401 means the user needed to sign in."], [29.0, 33.52, "The provider still saw the route, amount and sample addresses."], [33.6, 38.42, "Open the request record. We set confidentiality to basic and kept dry mode on."], [38.5, 42.62, "We sent no authorization header and received no deposit instructions."], [42.7, 45.92, "So what can we check on the user’s device?"], [46.0, 51.82, "The Anoma SDK encrypted and recovered a sample intent. All seven local checks passed."], [51.9, 56.02, "Even with a confidential swap, the deposit and payout stay public."], [56.1, 60.42, "Similar amounts and timing can link those transfers."], [60.5, 65.32, "Here’s a separate invoice for one USDC. The AnomaPay transfer was simulated."], [65.4, 70.12, "Your browser hashes the clearing record and compares it with two saved fields."], [70.2, 73.22, "Add one base unit to the amount."], [73.3, 76.52, "The final digit changed. The check fails."], [76.6, 80.92, "The computed hash differs from the recorded one."], [81.0, 86.42, "Reset the amount. The two hashes match again."], [86.5, 92.82, "Switch to the NEAR receipt. This draft stopped before requesting a quote."], [92.9, 98.72, "The same one-unit change breaks this match, too."], [98.8, 104.42, "Reset the amount to restore the original record."], [104.5, 109.92, "This page checks one digest. The local app runs 25 checks per receipt."], [110.0, 115.32, "Both drafts stay on HOLD. Matching records cannot prove that anyone paid."], [115.4, 119.92, "Try the receipt check without connecting a wallet."]];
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
