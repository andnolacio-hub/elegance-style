import express from "express";
import cors from "cors";
import multer from "multer";
import { Genlook } from "@genlook/api";

const app = express();
const port = process.env.PORT || 10000;

app.use(cors({
  origin: [
    "https://andnolacio-hub.github.io",
    "http://localhost:3000",
    "http://localhost:5173"
  ],
  methods: ["GET", "POST"],
  allowedHeaders: ["Content-Type"]
}));
app.use(express.json({ limit: "1mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ["image/jpeg", "image/png", "image/webp", "image/heic"];
    cb(allowed.includes(file.mimetype) ? null : new Error("Formato de imagem não aceito."), allowed.includes(file.mimetype));
  }
});

app.get("/", (_req, res) => {
  res.json({ status: "online", app: "ELEGANCE STYLE API" });
});

app.post("/api/try-on", upload.single("personPhoto"), async (req, res) => {
  try {
    if (!process.env.GENLOOK_API_KEY) {
      return res.status(500).json({ error: "A chave Genlook ainda não foi configurada no servidor." });
    }
    if (!req.file) {
      return res.status(400).json({ error: "Envie a foto da pessoa no campo personPhoto." });
    }

    const productImageUrl = String(req.body.productImageUrl || "").trim();
    const productTitle = String(req.body.productTitle || "Peça de roupa").trim();

    if (!productImageUrl || !/^https:\/\/.+/i.test(productImageUrl)) {
      return res.status(400).json({ error: "Informe o link HTTPS público da imagem da roupa." });
    }

    const client = new Genlook({ apiKey: process.env.GENLOOK_API_KEY });
    const { imageId } = await client.images.upload(req.file.buffer, {
      mimeType: req.file.mimetype
    });

    const result = await client.tryOn.createSync({
      person: { image: { source: { id: imageId } } },
      products: [{
        externalId: `elegance-${Date.now()}`,
        title: productTitle.slice(0, 120),
        images: [{ source: { url: productImageUrl } }]
      }]
    });

    return res.json({ resultImageUrl: result.resultImageUrl });
  } catch (error) {
    console.error("Try-on error:", error?.message || error);
    return res.status(502).json({
      error: error?.message || "Não foi possível gerar o provador agora. Tente novamente."
    });
  }
});

app.use((error, _req, res, _next) => {
  res.status(400).json({ error: error?.message || "Pedido inválido." });
});

app.listen(port, () => {
  console.log(`ELEGANCE STYLE API listening on ${port}`);
});
