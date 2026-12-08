# TattleTale NYC — third-party components

- PP-OCRv4 text detection and recognition models from PaddleOCR (Apache License 2.0), via the @gutenye/ocr-models package (MIT).
- License plate detector `models/plate-det.onnx`: YOLOv9-t, 384 px, from open-image-models by ankandrew (MIT License), file `yolo-v9-t-384-license-plates-end2end.onnx`. The YOLOv9 architecture is by Wang, Yeh and Liao (2024).
- License plate reader `models/plate-rec.onnx`: CCT-S v2 global model from fast-plate-ocr by ankandrew (MIT License), file `cct_s_v2_global.onnx`.
- ONNX Runtime Web (MIT License), Microsoft.
- exifr (MIT License).
- NYC street centerline (CSCL) from the NYC Department of City Planning, via NYC Open Data.
- 311 complaint statistics are queried live from NYC Open Data (311 Service Requests from 2020 to Present).

TattleTale is not affiliated with the City of New York.
