"""Local line readers. Accept only coordinate arrays over the companion's stdin."""
import json
import sys
from functools import cache
from pathlib import Path
from time import perf_counter

import numpy as np
import onnxruntime as ort
import yaml
from PIL import Image, ImageDraw
from tokenizers import Tokenizer

root = Path(__file__).parent / ".readers"
opts = ort.SessionOptions()
opts.intra_op_num_threads = 3
opts.add_session_config_entry("session.intra_op.allow_spinning", "0")


@cache
def session(name):
    return ort.InferenceSession(str(root / name), sess_options=opts, providers=["CPUExecutionProvider"])


def raster(lines, height, margin):
    pts = np.asarray([p for line in lines for p in line])
    x, y = pts.min(axis=0)
    w, h = pts.max(axis=0) - pts.min(axis=0)
    if h <= 0 or w > 80 * h:
        raise ValueError("Invalid line dimensions")
    ratio = height / h
    pad = int(height * margin)
    image = Image.new("L", (int(w * ratio) + 2 * pad, height + 2 * pad), 255)
    draw = ImageDraw.Draw(image)
    pen = round(height * 0.047)
    r = pen / 2
    for line in lines:
        path = [(pad+(u-x)*ratio, pad+(v-y)*ratio) for u, v in line]
        draw.line(path, fill=0, width=pen, joint="curve")
        for u,v in (path[0], path[-1]):
            draw.ellipse((u-r, v-r, u+r, v+r), fill=0)
    return image


def tensor(image):
    gray = np.asarray(image, dtype=np.float32) / 127.5 - 1
    return np.repeat(gray[None, None, :, :], 3, axis=1)


@cache
def alphabet():
    config = yaml.safe_load((root / "inference.yml").read_text())
    letters = [""] + config["PostProcess"]["character_dict"] + [" "]
    assert len(letters) == 18710
    return letters


def medium(lines):
    image = raster(lines, 144, 0.164)
    width = max(1, round(image.width * 48 / image.height))
    data = tensor(image.resize((width, 48), Image.Resampling.LANCZOS))
    data = np.pad(data, [(0,0)]*3 + [(0,max(0,320-width))])
    scores = session("inference.onnx").run(None, {"x": data})[0][0]
    ids = scores.argmax(axis=1)
    letters = alphabet()
    return "".join(letters[n] for i,n in enumerate(ids) if n and (i == 0 or n != ids[i-1])).strip()


@cache
def tokenizer():
    return Tokenizer.from_file(str(root / "tokenizer.json"))


def trocr(lines):
    image = raster(lines, 112, 0.14).resize((384,384), Image.Resampling.BILINEAR)
    features = session("encoder_model_quantized.onnx").run(None, {"pixel_values":tensor(image)})[0]
    decoder = session("decoder_model_merged_quantized.onnx")
    inputs = {"encoder_hidden_states":features}
    for x in decoder.get_inputs():
        if x.name.startswith("past_key_values."):
            inputs[x.name] = np.empty((1,16,0,64), dtype=np.float32)
    ids = []
    token = 2
    outputs = decoder.get_outputs()
    for step in range(96):
        inputs["input_ids"] = np.array([[token]], dtype=np.int64)
        inputs["use_cache_branch"] = np.array([step > 0])
        result = decoder.run(None,inputs)
        token = int(result[0][0,-1].argmax())
        if token == 2:
            break
        ids.append(token)
        for meta,value in zip(outputs[1:],result[1:]):
            if step and ".encoder." in meta.name:
                continue
            inputs[meta.name.replace("present.", "past_key_values.")] = value
    return tokenizer().decode(ids, skip_special_tokens=True).strip()


for line in sys.stdin:
    try:
        engine, strokes = json.loads(line)
        start = perf_counter()
        text = {"medium":medium,"trocr":trocr}[engine](strokes)
        answer = {"text":text,"engine":engine,"ms":round((perf_counter()-start)*1000)}
    except Exception as e:
        print(str(e)[:250],file=sys.stderr)
        answer = {"error":"Reader failed"}
    print(json.dumps(answer), flush=True)
