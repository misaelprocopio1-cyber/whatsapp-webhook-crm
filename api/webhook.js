const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || "bipper_crm_2026";

export default function handler(req, res) {
  if (req.method === "GET") {
    return handleVerification(req, res);
  }

  if (req.method === "POST") {
    return handleMessage(req, res);
  }

  res.status(405).json({ error: "Method not allowed" });
}

function handleVerification(req, res) {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("Webhook verificado correctamente");
    return res.status(200).send(challenge);
  }

  console.warn("Verificación fallida — token incorrecto o modo inválido");
  return res.status(403).json({ error: "Forbidden" });
}

function handleMessage(req, res) {
  const body = req.body;

  if (body?.object !== "whatsapp_business_account") {
    return res.status(404).json({ error: "Not a WhatsApp event" });
  }

  const entries = body.entry ?? [];

  for (const entry of entries) {
    const changes = entry.changes ?? [];

    for (const change of changes) {
      const value = change.value;

      // Mensajes entrantes
      const messages = value?.messages ?? [];
      for (const message of messages) {
        processMessage(message, value.metadata);
      }

      // Actualizaciones de estado (enviado, entregado, leído)
      const statuses = value?.statuses ?? [];
      for (const status of statuses) {
        processStatus(status);
      }
    }
  }

  // WhatsApp exige un 200 rápido
  res.status(200).json({ status: "ok" });
}

function processMessage(message, metadata) {
  const from = message.from;
  const messageId = message.id;
  const timestamp = new Date(Number(message.timestamp) * 1000).toISOString();
  const phoneNumberId = metadata?.phone_number_id;

  let content = null;

  switch (message.type) {
    case "text":
      content = message.text?.body;
      console.log(`[MSG] De: ${from} | ID: ${messageId} | Texto: "${content}" | ${timestamp}`);
      break;

    case "image":
      content = message.image?.id;
      console.log(`[IMG] De: ${from} | MediaID: ${content} | ${timestamp}`);
      break;

    case "audio":
      content = message.audio?.id;
      console.log(`[AUDIO] De: ${from} | MediaID: ${content} | ${timestamp}`);
      break;

    case "document":
      content = message.document?.id;
      console.log(`[DOC] De: ${from} | MediaID: ${content} | ${timestamp}`);
      break;

    case "interactive":
      content = message.interactive?.button_reply?.id ?? message.interactive?.list_reply?.id;
      console.log(`[INTERACTIVE] De: ${from} | Reply: ${content} | ${timestamp}`);
      break;

    default:
      console.log(`[${message.type.toUpperCase()}] De: ${from} | ${timestamp}`);
  }

  // TODO: enviar a tu CRM / base de datos
  // await saveToCRM({ from, messageId, phoneNumberId, type: message.type, content, timestamp });
}

function processStatus(status) {
  console.log(`[STATUS] ID: ${status.id} | Estado: ${status.status} | Para: ${status.recipient_id}`);
  // TODO: actualizar estado del mensaje en tu CRM
}
