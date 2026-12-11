# Open Image Denoise weights

`rt_hdr_alb_nrm.tza`: the guided (albedo + normal) HDR ray-tracing denoiser weights from
https://github.com/RenderKit/oidn-weights, licensed under the Apache License 2.0
(Copyright Intel Corporation). Shipped with the app so that **Render photo** can clean the last
grain out of a picture without an internet connection (see `src/render/photoRender.ts`).
