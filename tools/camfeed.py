"""Tests: a pretend iPhone camera that shows a picture you choose. use: feed(ctx) before opening pages, then show(page, 'file.jpg')"""
import base64
INIT = """(() => {
  const cv = document.createElement('canvas'); cv.width = 1200; cv.height = 1600;
  const x = cv.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#777'; x.fillRect(0, 0, 1200, 1600);
  window.__cam = { opened: 0, live: null, show: src => new Promise(r => { const i = new Image(); i.onload = () => { x.drawImage(i, 0, 0, 1200, 1600); r(true); }; i.src = src; }) };
  const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = async c => {
    if (!c.video) return real(c);
    if (window.__cam.deny) throw new DOMException('denied', 'NotAllowedError');
    window.__cam.opened++;
    const s = cv.captureStream(12); window.__cam.live = s.getTracks()[0];
    window.__cam.tick = window.__cam.tick || setInterval(() => { const d = x.getImageData(0, 0, 1, 1); x.putImageData(d, 0, 0); }, 80);
    return s;
  };
})()"""
def feed(ctx): ctx.add_init_script(INIT)
def show(page, path, wait=350):
    page.evaluate("src => window.__cam.show(src)", 'data:image/jpeg;base64,' + base64.b64encode(open(path, 'rb').read()).decode())
    page.wait_for_timeout(wait)
