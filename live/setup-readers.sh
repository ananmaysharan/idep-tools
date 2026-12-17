#!/bin/sh
set -eu
cd "$(dirname "$0")"
mkdir -p .readers
cd .readers
python3 -m venv env
env/bin/python -m pip install --disable-pip-version-check --no-cache-dir -q 'onnxruntime>=1.21,<2' 'numpy>=1.26,<3' 'Pillow>=11,<13' 'tokenizers>=0.20,<1' PyYAML
fetch(){
  dest=${1##*/}
  if [ ! -s "$dest" ]; then
    echo "Downloading $dest"
    curl --retry 3 -fLsS "https://huggingface.co/$1" -o "$dest.part"
    if [ -n "${2:-}" ]; then echo "$2  $dest.part" | shasum -a 256 -c -; fi
    mv "$dest.part" "$dest"
  fi
}
paddle=PaddlePaddle/PP-OCRv6_medium_rec_onnx/resolve/50c7eacafc52fa7bcf4194e8cd08e46f8558504b
trocr=Xenova/trocr-base-handwritten/resolve/e301d1c4c4d4ece88f164518eb7aee07062eaca2
fetch "$paddle/inference.yml"
fetch "$paddle/inference.onnx" 9c09abf0957f7968c7586464b7397b84ad2387a0497a351af40e9acc71b673ba
fetch "$trocr/tokenizer.json"
fetch "$trocr/onnx/encoder_model_quantized.onnx" 8689f7a6122816789922e2e4f1063646ab69396ad0d1144437bba95dcbab5c86
fetch "$trocr/onnx/decoder_model_merged_quantized.onnx" 624f81a5e10206b7757b08d1fa821a19b7cbbf3970385a934f3cf0529efdfc43
