import numpy as np
from PIL import Image, ImageFilter
def load(n):
    im = Image.open(n+'_crop.png').convert('RGB'); d = Image.open(n+'_depth16.png')
    return im, np.asarray(d, np.float32)/65535.0
def mask_of(im):
    a = np.asarray(im, np.float32); H, W, _ = a.shape
    # background colour per row, from the outer 12px on both sides
    edge = np.concatenate([a[:, :12], a[:, -12:]], axis=1)
    bg = np.median(edge, axis=1)[:, None, :]
    dist = np.abs(a - bg).sum(axis=2)
    m = Image.fromarray(((dist > 42)*255).astype(np.uint8))
    m = m.filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(9)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.GaussianBlur(1.5))
    return np.asarray(m, np.float32)/255.0 > 0.5
def pca_align(m):
    ys, xs = np.nonzero(m); c = np.array([xs.mean(), ys.mean()]); p = np.stack([xs, ys], 1) - c
    w, v = np.linalg.eigh(np.cov(p.T)); ax = v[:, 1]
    far = p[np.argmax((p**2).sum(1))]
    if np.dot(far, ax) < 0: ax = -ax          # nose = farthest tip
    return c, ax
def top_view(n, ext, size=(1536, 1024)):
    im, d = load(n); m = mask_of(im)
    c, ax = pca_align(m); ang = 150.0
    mi = Image.fromarray((m*255).astype(np.uint8))
    di = Image.fromarray((d*m).astype(np.float32), mode='F')
    outs = []
    for img, mode in ((im, 'RGB'), (di, 'F'), (mi, 'L')):
        # rotate about centroid so the nose axis points to image +x
        r = img.rotate(ang, resample=Image.BICUBIC, center=tuple(c), expand=False, fillcolor=0 if mode != 'RGB' else (0,0,0))
        outs.append(r)
    mr = np.asarray(outs[2]) > 127; ys, xs = np.nonzero(mr)
    box = (xs.min(), ys.min(), xs.max()+1, ys.max()+1)
    res = []
    for o in outs:
        res.append(o.crop(box).resize(size, Image.BICUBIC))
    res[0].save(n+'_top_col.png'); 
    dd = np.asarray(res[1], np.float32); mm = np.asarray(res[2], np.float32)/255
    # normalise height inside the ship, 0 outside
    inside = dd[mm > 0.5]; lo, hi = np.percentile(inside, 2), np.percentile(inside, 98)
    h = np.clip((dd-lo)/(hi-lo), 0, 1)*(mm > 0.5)
    Image.fromarray((h*255).astype(np.uint8)).save(n+'_top_h.png'); res[2].save(n+'_top_m.png')
    # relief textures: unrotated crop of the original, background removed
    bb = np.nonzero(m); b2 = (bb[1].min()-10, bb[0].min()-10, bb[1].max()+10, bb[0].max()+10)
    im.crop(b2).save(n+'_rel_col.png')
    hh = np.clip((d-np.percentile(d[m], 2))/(np.percentile(d[m], 98)-np.percentile(d[m], 2)), 0, 1)*m
    Image.fromarray((hh*255).astype(np.uint8)).crop(b2).save(n+'_rel_h.png')
    Image.fromarray((m*255).astype(np.uint8)).crop(b2).save(n+'_rel_m.png')
    print(n, 'angle', round(ang), 'box', box, 'rel', b2)
for n in ('crescent', 'raptor'): top_view(n, None)
