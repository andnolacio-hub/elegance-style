import express from "express";
import cors from "cors";
import multer from "multer";

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }
});

const PORT = process.env.PORT || 3000;
const GENLOOK_BASE = "https://api.genlook.app/tryon/v1";

app.get("/", (_req, res) => {
  res.json({ status: "online", app: "ELEGANCE STYLE API" });
});

app.post("/api/try-on", upload.single("personPhoto"), async (req, res) => {
  try {
    const apiKey = process.env.GENLOOK_API_KEY;
    if (!apiKey) {
      return res.status(500).json({ error: "A chave Genlook não está configurada no servidor." });
    }

    if (!req.file) {
      return res.status(400).json({ error: "Envie uma foto da pessoa." });
    }

    const productImageUrl = String(req.body.productImageUrl || "").trim();
    const productTitle = String(req.body.productTitle || "Roupa").trim();

    if (!/^https:\/\/\S+$/i.test(productImageUrl)) {
      return res.status(400).json({ error: "Informe uma URL HTTPS válida para a imagem da roupa." });
    }

    // Nome ASCII fixo evita caracteres especiais no cabeçalho multipart.
    const mimeType = ["image/jpeg", "image/png", "image/webp", "image/heic"].includes(req.file.mimetype)
      ? req.file.mimetype
      : "image/jpeg";
    const extension = mimeType === "image/png" ? "png" :
      mimeType === "image/webp" ? "webp" :
      mimeType === "image/heic" ? "heic" : "jpg";

    const form = new FormData();
    const photoBlob = new Blob([new Uint8Array(req.file.buffer)], { type: mimeType });
    form.append("file", photoBlob, `person.${extension}`);

    const uploadResponse = await fetch(`${GENLOOK_BASE}/images/upload`, {
      method: "POST",
      headers: { "x-api-key": apiKey },
      body: form
    });

    const uploadText = await uploadResponse.text();
    let uploadData;
    try { uploadData = JSON.parse(uploadText); }
    catch { uploadData = { message: uploadText }; }

    if (!uploadResponse.ok || !uploadData.imageId) {
      console.error("Genlook upload error:", uploadResponse.status, uploadData);
      return res.status(502).json({
        error: uploadData.message || uploadData.error || "O Genlook não aceitou o envio da foto.",
        stage: "photo_upload",
        status: uploadResponse.status
      });
    }

    const tryOnResponse = await fetch(`${GENLOOK_BASE}/try-on/sync`, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        products: [{
          externalId: `elegance-${Date.now()}`,
          title: productTitle || "Roupa",
          description: productTitle || "Peça de roupa para experimentação virtual.",
          images: [{ source: { url: productImageUrl } }]
        }],
        person: { image: { source: { id: uploadData.imageId } } }
      }),
      signal: AbortSignal.timeout(100000)
    });

    const resultText = await tryOnResponse.text();
    let resultData;
    try { resultData = JSON.parse(resultText); }
    catch { resultData = { message: resultText }; }

    if (!tryOnResponse.ok || !resultData.resultImageUrl) {
      console.error("Genlook try-on error:", tryOnResponse.status, resultData);
      return res.status(502).json({
        error: resultData.message || resultData.error || "A foto foi enviada, mas o Genlook não concluiu a experimentação.",
        stage: "try_on",
        status: tryOnResponse.status,
        generationId: resultData.generationId
      });
    }

    return res.json({
      success: true,
      resultImageUrl: resultData.resultImageUrl,
      message: "Experimentação concluída."
    });
  } catch (error) {
    console.error("Try-on server error:", error);
    return res.status(500).json({
      error: error.name === "TimeoutError"
        ? "O provador demorou mais que o esperado. Tente novamente."
        : (error.message || "Erro interno ao processar a experimentação.")
    });
  }
});

app.listen(PORT, () => console.log(`ELEGANCE STYLE API running on port ${PORT}`));
