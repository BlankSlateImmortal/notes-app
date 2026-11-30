// Voice memos. Works offline; the recording is saved as an attachment.
export async function startRecording({ onTick } = {}) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) throw new Error('Recording not supported');
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
    .find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };

  const AC = window.AudioContext || window.webkitAudioContext;
  const ac = new AC();
  const an = ac.createAnalyser();
  an.fftSize = 512;
  ac.createMediaStreamSource(stream).connect(an);
  const buf = new Uint8Array(an.fftSize);

  const t0 = performance.now();
  let raf = 0;
  const loop = () => {
    an.getByteTimeDomainData(buf);
    let peak = 0;
    for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
    onTick?.((performance.now() - t0) / 1000, Math.min(1, peak / 100));
    raf = requestAnimationFrame(loop);
  };
  loop();
  rec.start(250);

  return {
    stop: () => new Promise((resolve) => {
      rec.onstop = () => {
        cancelAnimationFrame(raf);
        stream.getTracks().forEach((t) => t.stop());
        ac.close();
        const seconds = (performance.now() - t0) / 1000;
        resolve({ blob: new Blob(chunks, { type: (rec.mimeType || mime || 'audio/webm').split(';')[0] }), seconds });
      };
      rec.stop();
    }),
  };
}
