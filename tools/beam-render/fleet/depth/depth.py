import sys, numpy as np, onnxruntime as ort
from PIL import Image
sess = ort.InferenceSession('da2s.onnx', providers=['CPUExecutionProvider'])
inp = sess.get_inputs()[0]; print(inp.name, inp.shape)
R = '/home/antholonious/Downloads/notes-ref/cabinet/'
for name, f in [('crescent','spaceship1.jpg'),('enforcer','spaceship.jpg'),('raptor','spaceshp2.jpg'),('halo','spaceship4.jpg')]:
    if name in ('enforcer','halo'): continue
    im = Image.open(R+f).convert('RGB'); W, H = im.size
    if name == 'raptor':   # drop the Bungie footer bar and the three small turnarounds
        im = im.crop((280, 30, 1198, 640)); W, H = im.size
    S = 518
    a = np.asarray(im.resize((S, S), Image.BICUBIC), dtype=np.float32) / 255.0
    a = (a - np.array([0.485,0.456,0.406], np.float32)) / np.array([0.229,0.224,0.225], np.float32)
    out = sess.run(None, {inp.name: a.transpose(2,0,1)[None]})[0].squeeze()
    d = (out - out.min()) / (out.max() - out.min())
    d = Image.fromarray((d*65535).astype(np.uint16)).resize((W, H), Image.BICUBIC)
    d.save(name + '_depth16.png')
    Image.fromarray((np.asarray(d, np.float32)/257).astype(np.uint8)).save(name + '_depth8.png')
    im.save(name + '_crop.png'); print(name, W, H)
