# TattleTale NYC — third-party components

- PP-OCRv4 text detection and recognition models from PaddleOCR (Apache License 2.0), via the @gutenye/ocr-models package (MIT).
- License plate detector `models/plate-det.onnx`: YOLOv9-t, 384 px, from open-image-models by ankandrew, file `yolo-v9-t-384-license-plates-end2end.onnx`, shipped unmodified. The YOLOv9 architecture is by Wang, Yeh and Liao (2024).
  - **Licence caveat.** The open-image-models project is MIT-licensed. Its author says these weights were trained with his fork of the reference YOLOv9 code, which is GPL-3.0 ([open-image-models issue 22](https://github.com/ankandrew/open-image-models/issues/22), 2026-06-14; [fast-alpr issue 47](https://github.com/ankandrew/fast-alpr/issues/47)), on about 11,000 images gathered from the web, mostly from open datasets ([issue 14](https://github.com/ankandrew/open-image-models/issues/14)). Whether training with GPL code makes the weights GPL is unsettled, and the author does not say either way. TattleTale ships none of that code.
  - **Alternatives looked for on 2026-12-08**, with weights, training code and data all clearly permissive, and measured on the same 222 benchmark photos (is the top box the labelled plate?): OpenCV's LPD-YuNet (Apache-2.0, 4 MB, trained on Chinese plates) put its top box on the plate in 107 of the 222 at the same cost per frame, and in 191 with nine tiles at ten times the cost, against 219 for the detector here. An RT-DETRv2-R18 fine-tuned on Open Images' plate class (Apache-2.0, `Topurrra/rtdetr-license-plate-detection-onnx` on Hugging Face) matched it at 219 of 222, but is 79 MB against 7.8 MB and took 2.0 s a frame against 0.1 s in the same single-threaded browser runtime. Neither is a like-for-like replacement, so the detector stays and this caveat stays. A plate detector retrained on permissive code at this size (RF-DETR nano or YOLOX-nano on Open Images) would settle it; none is published yet.
- License plate reader `models/plate-rec.onnx`: CCT-S v2 global model from fast-plate-ocr by ankandrew (MIT License), file `cct_s_v2_global.onnx`.
- ONNX Runtime Web (MIT License), Microsoft.
- exifr (MIT License).
- NYC street centerline (CSCL) from the NYC Department of City Planning, via NYC Open Data.
- 311 complaint statistics are queried live from NYC Open Data (311 Service Requests from 2020 to Present).

TattleTale is not affiliated with the City of New York.
