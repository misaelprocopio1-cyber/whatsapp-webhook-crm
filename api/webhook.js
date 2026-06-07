import { createClient } from "@supabase/supabase-js";

const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || "bipper_crm_2026";
const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_KEY
);

export default async function handler(req, res) {
  if (req.method === "GET") return handleVerification(req, res);
  if (req.method === "POST") return handleMessage(req, res);
  res.status(405).json({ error: "Method not allowed" });
}

// ─── Verificación de Meta ────────────────────────────────────────────────────
function handleVerification(req, res) {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    console.log("Webhook verificado correctamente");
    return res.status(200).send(challenge);
  }
  return res.status(403).json({ error: "Forbidden" });
}

// ─── Mensajes entrantes ──────────────────────────────────────────────────────
async function handleMessage(req, res) {
  const body = req.body;
  if (body?.object !== "whatsapp_business_account") {
    return res.status(404).json({ error: "Not a WhatsApp event" });
  }

  const entries = body.entry ?? [];
  for (const entry of entries) {
    for (const change of entry.changes ?? []) {
      const value = change.value;
      for (const message of value?.messages ?? []) {
        await processMessage(message, value.metadata);
      }
    }
  }

  res.status(200).json({ status: "ok" });
}

// ─── Procesar y guardar mensaje ──────────────────────────────────────────────
async function processMessage(message, metadata) {
  const phone = message.from;
  const waMessageId = message.id;
  const body = message.text?.body ?? `[${message.type}]`;

  console.log(`[MSG] De: ${phone} | Texto: "${body}"`);

  // 1. Buscar o crear contacto
  let { data: contact } = await supabase
    .from("contacts")
    .select("*")
    .eq("phone", phone)
    .single();

  if (!contact) {
    // Asignar al próximo agente disponible (round robin)
    const agent = await getNextAgent();

    const { data: newContact } = await supabase
      .from("contacts")
      .insert({ phone, assigned_to: agent?.id ?? null })
      .select()
      .single();

    contact = newContact;
    console.log(`[NEW CONTACT] ${phone} asignado a agente: ${agent?.name ?? "sin asignar"}`);
  }

  // 2. Buscar o crear conversación abierta
  let { data: conversation } = await supabase
    .from("conversations")
    .select("*")
    .eq("contact_id", contact.id)
    .eq("status", "open")
    .single();

  if (!conversation) {
    const { data: newConv } = await supabase
      .from("conversations")
      .insert({ contact_id: contact.id, status: "open", last_message_at: new Date() })
      .select()
      .single();

    conversation = newConv;
  } else {
    // Actualizar timestamp del último mensaje
    await supabase
      .from("conversations")
      .update({ last_message_at: new Date() })
      .eq("id", conversation.id);
  }

  // 3. Guardar mensaje
  await supabase.from("messages").insert({
    conversation_id: conversation.id,
    from_me: false,
    body,
    wa_message_id: waMessageId,
  });

  console.log(`[SAVED] Mensaje guardado en conversación ${conversation.id}`);
}

// ─── Round robin de agentes ──────────────────────────────────────────────────
async function getNextAgent() {
  // Obtener agentes activos
  const { data: agents } = await supabase
    .from("agents")
    .select("*")
    .eq("active", true);

  if (!agents || agents.length === 0) return null;

  // Contar cuántos contactos tiene cada agente y asignar al que menos tiene
  const { data: counts } = await supabase
    .from("contacts")
    .select("assigned_to");

  const countMap = {};
  for (const agent of agents) countMap[agent.id] = 0;
  for (const c of counts ?? []) {
    if (c.assigned_to && countMap[c.assigned_to] !== undefined) {
      countMap[c.assigned_to]++;
    }
  }

  // Elegir el agente con menos contactos
  const sorted = agents.sort((a, b) => countMap[a.id] - countMap[b.id]);
  return sorted[0];
}
