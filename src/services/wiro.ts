import CryptoJS from "crypto-js";

const WIRO_API_KEY = "l69o3hdu9lwj2y8b0a9ininhg6cs6mws";
const WIRO_API_SECRET =
  "f2b01b2f1d68472d3122efa3372f657be8433d6848ad58b863acc9efcb4c8246";

const LLM_RUN_URL = "https://api.wiro.ai/v1/Run/google/gemini-2-5-flash";
const IMAGE_RUN_URL =
  "https://api.wiro.ai/v1/Run/black-forest-labs/flux-2-klein-base-4b";
const TTS_RUN_URL = "https://api.wiro.ai/v1/Run/elevenlabs/text-to-speech";
const STT_RUN_URL = "https://api.wiro.ai/v1/Run/elevenlabs/speech-to-text";
const TASK_DETAIL_URL = "https://api.wiro.ai/v1/Task/Detail";

const SUSPECT_VOICES = [
  "29vD33N1CtxCmqQRPOHJ", // Drew
  "EXAVITQu4vr4xnSDxMaL", // Sarah
  "JBFqnCBsd6RMkjVDRZzb", // George
];

const TERMINAL_STATUSES = ["task_postprocess_end", "task_cancel"];

function getAuthHeaders(): Record<string, string> {
  const nonce = Math.floor(Date.now() / 1000).toString();
  const signature = CryptoJS.HmacSHA256(
    WIRO_API_SECRET + nonce,
    WIRO_API_KEY,
  ).toString();

  return {
    "x-api-key": WIRO_API_KEY,
    "x-nonce": nonce,
    "x-signature": signature,
  };
}

// ── Types ────────────────────────────────────────────────────────────────────

interface RunTaskResponse {
  errors: string[];
  taskid: string;
  socketaccesstoken: string;
  result: boolean;
}

interface TaskDetailOutput {
  url: string;
  contenttype: string;
}

interface TaskDetail {
  id: string;
  status: string;
  debugoutput: string;
  debugerror: string;
  outputs?: TaskDetailOutput[];
}

interface TaskDetailResponse {
  errors: string[];
  tasklist: TaskDetail[];
  result: boolean;
}

export interface GameScenario {
  scenarioDetails: {
    victimName: string;
    victimBackground: string;
    globalStylePrompt: string;
  };
  theTruth: {
    killerId: string;
    actualEvents: string;
    successEndingText: string;
    failureEndingText: string;
  };
  scene: {
    narratorText: string;
    sceneImagePrompt: string;
  };
  evidences: {
    id: string;
    name: string;
    detailText: string;
    imagePrompt: string;
  }[];
  suspects: {
    id: string;
    name: string;
    relationship: string;
    initialTestimony: string;
    secretTruth: string;
    avatarImagePrompt: string;
  }[];
}

// ── JSON Repair ──────────────────────────────────────────────────────────────

/**
 * 1) Strip ```json / ``` markers
 * 2) Take from first { to end of string
 * 3) Fix mismatched brackets AND close unclosed ones
 * 4) JSON.parse
 * 5) Recursively remove spaces from all key names
 * 6) Fix known ID values (suspect _2 → suspect_2)
 */
function parseScenarioJSON(raw: string): GameScenario {
  let text = raw.trim();

  // Step 1: strip code block markers
  text = text.replace(/^```(?:json)?\s*/, "");
  text = text.replace(/\s*```\s*$/, "");
  text = text.trim();

  // Step 2: find first {
  const start = text.indexOf("{");
  if (start === -1) throw new Error("No JSON object found in output");
  text = text.substring(start);

  // Step 3: fix bracket mismatches + close unclosed brackets
  text = repairBrackets(text);

  // Step 4: parse
  const obj = JSON.parse(text);

  // Step 5: normalize all keys (remove spaces)
  const normalized = normalizeKeys(obj);

  // Step 6: fix ID values like "suspect _2" → "suspect_2"
  fixIdValues(normalized);

  return normalized as GameScenario;
}

function repairBrackets(text: string): string {
  const out: string[] = [];
  const stack: string[] = [];
  let inStr = false;
  let esc = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (esc) {
      esc = false;
      out.push(c);
      continue;
    }
    if (c === "\\" && inStr) {
      esc = true;
      out.push(c);
      continue;
    }
    if (c === '"') {
      inStr = !inStr;
      out.push(c);
      continue;
    }
    if (inStr) {
      out.push(c);
      continue;
    }
    if (c === "{" || c === "[") {
      stack.push(c);
      out.push(c);
    } else if (c === "}") {
      const last = stack.pop();
      out.push(last === "[" ? "]" : "}");
    } else if (c === "]") {
      const last = stack.pop();
      out.push(last === "{" ? "}" : "]");
    } else {
      out.push(c);
    }
  }

  // close anything still open
  while (stack.length > 0) {
    const open = stack.pop();
    out.push(open === "{" ? "}" : "]");
  }

  return out.join("");
}

function normalizeKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeKeys);
  if (value && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const clean = k.replace(/\s+/g, "");
      result[clean] = normalizeKeys(v);
    }
    return result;
  }
  return value;
}

function fixIdValues(obj: unknown): void {
  if (!obj || typeof obj !== "object") return;
  if (Array.isArray(obj)) {
    obj.forEach(fixIdValues);
    return;
  }
  const record = obj as Record<string, unknown>;
  for (const [key, val] of Object.entries(record)) {
    if (typeof val === "string") {
      if (key === "id" || key === "killerId") {
        record[key] = val.replace(/\s+/g, "");
      }
    } else {
      fixIdValues(val);
    }
  }
}

// ── Wiro API ─────────────────────────────────────────────────────────────────

async function submitLLMTask(
  systemPrompt: string,
  userPrompt: string,
): Promise<string> {
  const headers = getAuthHeaders();

  const formData = new FormData();
  formData.append("prompt", userPrompt);
  formData.append("systemInstructions", systemPrompt);
  formData.append("thinkingBudget", "0");
  formData.append("temperature", "1");
  formData.append("topP", "0.95");
  formData.append("maxOutputTokens", "65536");

  const res = await fetch(LLM_RUN_URL, {
    method: "POST",
    headers,
    body: formData,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Wiro LLM error (${res.status}): ${text}`);
  }

  const data: RunTaskResponse = await res.json();
  if (!data.result || data.errors.length > 0) {
    throw new Error(`LLM submit failed: ${data.errors.join(", ")}`);
  }

  return data.taskid;
}

async function submitTTSTask(text: string, voiceId: string): Promise<string> {
  const headers = getAuthHeaders();

  const formData = new FormData();
  formData.append("prompt", text);
  formData.append("model", "eleven_flash_v2_5");
  formData.append("voice", voiceId);
  formData.append("outputFormat", "mp3_44100_128");

  const res = await fetch(TTS_RUN_URL, {
    method: "POST",
    headers,
    body: formData,
  });

  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Wiro TTS error (${res.status}): ${t}`);
  }

  const data: RunTaskResponse = await res.json();
  if (!data.result || data.errors.length > 0) {
    throw new Error(`TTS submit failed: ${data.errors.join(", ")}`);
  }

  return data.taskid;
}

async function submitImageTask(prompt: string): Promise<string> {
  const headers = getAuthHeaders();

  const formData = new FormData();
  formData.append("prompt", prompt);
  formData.append("steps", "30");
  formData.append("scale", "4");
  formData.append("samples", "1");
  formData.append("seed", "0");
  formData.append("width", "1024");
  formData.append("height", "1024");

  const res = await fetch(IMAGE_RUN_URL, {
    method: "POST",
    headers,
    body: formData,
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Wiro Image error (${res.status}): ${text}`);
  }

  const data: RunTaskResponse = await res.json();
  if (!data.result || data.errors.length > 0) {
    throw new Error(`Image submit failed: ${data.errors.join(", ")}`);
  }

  return data.taskid;
}

async function pollForText(
  taskId: string,
  onStatusChange?: (status: string) => void,
): Promise<string> {
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 2000));

    const headers = getAuthHeaders();
    const fd = new FormData();
    fd.append("taskid", taskId);

    const res = await fetch(TASK_DETAIL_URL, {
      method: "POST",
      headers,
      body: fd,
    });
    if (!res.ok) continue;

    const data: TaskDetailResponse = await res.json();
    if (!data.result || !data.tasklist?.length) continue;

    const task = data.tasklist[0];
    onStatusChange?.(task.status);

    if (!TERMINAL_STATUSES.includes(task.status)) continue;
    if (task.status === "task_cancel") throw new Error("Task cancelled");

    if (task.debugoutput) {
      console.log(
        "[Wiro] debugoutput received, length:",
        task.debugoutput.length,
      );
      console.log("[Wiro] task:", task);
      return task.debugoutput;
    }

    throw new Error("Task done but debugoutput empty");
  }
  throw new Error("Polling timed out");
}

async function pollForImage(
  taskId: string,
  onStatusChange?: (status: string) => void,
): Promise<string> {
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 2000));

    const headers = getAuthHeaders();
    const fd = new FormData();
    fd.append("taskid", taskId);

    const res = await fetch(TASK_DETAIL_URL, {
      method: "POST",
      headers,
      body: fd,
    });
    if (!res.ok) continue;

    const data: TaskDetailResponse = await res.json();
    if (!data.result || !data.tasklist?.length) continue;

    const task = data.tasklist[0];
    onStatusChange?.(task.status);

    if (!TERMINAL_STATUSES.includes(task.status)) continue;
    if (task.status === "task_cancel") throw new Error("Image task cancelled");

    const url = task.outputs?.[0]?.url;
    if (url) {
      console.log("[Wiro] Image ready:", url);
      return url;
    }

    throw new Error("Image task done but no output URL");
  }
  throw new Error("Image polling timed out");
}

// ── Public API ───────────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `Sen usta bir dedektiflik oyunu senaristi ve oyun tasarımcısısın. Görevin, rastgele, mantıklı ve çözülebilir bir cinayet/suç senaryosu kurgulayarak aşağıdaki JSON formatında, EKSİKSİZ ve PARSE EDİLEBİLİR bir çıktı üretmektir.

KURALLAR:
1. GÖRSEL PROMPTLARI (globalStylePrompt, sceneImagePrompt, imagePrompt, avatarImagePrompt): KESİNLİKLE İNGİLİZCE yaz. Her promptun sonuna "no text, no words, no letters, no watermarks, no typography" ekle.
2. METİNLER VE HİKAYE: KESİNLİKLE TÜRKÇE yaz.
3. 3 şüpheliden sadece 1'i katil. Diğer 2'sinin de sakladığı sırlar olsun.
4. Sadece geçerli JSON döndür. Markdown veya açıklama ekleme.
5. JSON'un tüm parantezlerini kapat. Yanıtı yarıda kesme.

JSON YAPISI:
{
  "scenarioDetails": {
    "victimName": "string",
    "victimBackground": "string",
    "globalStylePrompt": "string (English)"
  },
  "theTruth": {
    "killerId": "suspect_1 | suspect_2",
    "actualEvents": "string",
    "successEndingText": "string",
    "failureEndingText": "string"
  },
  "scene": {
    "narratorText": "string",
    "sceneImagePrompt": "string (English)"
  },
  "evidences": [
    { "id": "evidence_1", "name": "string", "detailText": "string", "imagePrompt": "string (English)" },
    { "id": "evidence_2", "name": "string", "detailText": "string", "imagePrompt": "string (English)" },
  ],
  "suspects": [
    { "id": "suspect_1", "name": "string", "relationship": "string", "initialTestimony": "string", "secretTruth": "string", "avatarImagePrompt": "string (English)" },
    { "id": "suspect_2", "name": "string", "relationship": "string", "initialTestimony": "string", "secretTruth": "string", "avatarImagePrompt": "string (English)" },
  ]
}`;

export async function generateGameScenario(
  onStatusChange?: (status: string) => void,
): Promise<GameScenario> {
  const taskId = await submitLLMTask(
    SYSTEM_PROMPT,
    "Yeni ve özgün bir dedektiflik oyunu senaryosu üret. JSON formatında döndür.",
  );

  const raw = await pollForText(taskId, onStatusChange);

  console.log("[Wiro] Raw debugoutput:", raw);

  const scenario = parseScenarioJSON(raw);

  console.log("[Wiro] Parsed scenario:", JSON.stringify(scenario, null, 2));

  return scenario;
}

export interface GameImages {
  sceneImageUrl: string;
  evidenceImageUrls: Record<string, string>;
  suspectImageUrls: Record<string, string>;
}

export async function generateAllImages(
  scenario: GameScenario,
  onStatusChange?: (status: string) => void,
): Promise<GameImages> {
  const style = scenario.scenarioDetails.globalStylePrompt;

  const jobs: { key: string; prompt: string }[] = [
    { key: "scene", prompt: `${scenario.scene.sceneImagePrompt} ${style}` },
    ...scenario.evidences.map((e) => ({
      key: `evidence:${e.id}`,
      prompt: `${e.imagePrompt} ${style}`,
    })),
    ...scenario.suspects.map((s) => ({
      key: `suspect:${s.id}`,
      prompt: `${s.avatarImagePrompt} ${style}`,
    })),
  ];

  console.log(`[Wiro] Submitting ${jobs.length} image tasks in parallel...`);

  const taskIds = await Promise.all(
    jobs.map(async (job) => {
      const taskId = await submitImageTask(job.prompt);
      console.log(`[Wiro] Image task submitted: ${job.key} → ${taskId}`);
      return { ...job, taskId };
    }),
  );

  let completed = 0;
  const results = await Promise.all(
    taskIds.map(async ({ key, taskId }) => {
      const url = await pollForImage(taskId);
      completed++;
      onStatusChange?.(`Görseller: ${completed}/${jobs.length}`);
      console.log(`[Wiro] Image ready: ${key} → ${url}`);
      return { key, url };
    }),
  );

  const images: GameImages = {
    sceneImageUrl: "",
    evidenceImageUrls: {},
    suspectImageUrls: {},
  };

  for (const { key, url } of results) {
    if (key === "scene") {
      images.sceneImageUrl = url;
    } else if (key.startsWith("evidence:")) {
      images.evidenceImageUrls[key.replace("evidence:", "")] = url;
    } else if (key.startsWith("suspect:")) {
      images.suspectImageUrls[key.replace("suspect:", "")] = url;
    }
  }

  return images;
}

export type GameAudio = Record<string, string>;

export { NARRATOR_VOICE, SUSPECT_VOICES };

export async function generateImage(prompt: string): Promise<string> {
  const taskId = await submitImageTask(prompt);
  return pollForImage(taskId);
}

export async function generateImageEdit(
  inputImageUrl: string,
  prompt: string,
): Promise<string> {
  const headers = getAuthHeaders();

  const formData = new FormData();
  formData.append("inputImage", inputImageUrl);
  formData.append("prompt", prompt);
  formData.append("steps", "30");
  formData.append("scale", "4");
  formData.append("samples", "1");
  formData.append("seed", "0");
  formData.append("width", "1024");
  formData.append("height", "1024");

  const res = await fetch(IMAGE_RUN_URL, {
    method: "POST",
    headers,
    body: formData,
  });

  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Wiro Image Edit error (${res.status}): ${t}`);
  }

  const data: RunTaskResponse = await res.json();
  if (!data.result || data.errors.length > 0) {
    throw new Error(`Image Edit submit failed: ${data.errors.join(", ")}`);
  }

  return pollForImage(data.taskid);
}

export async function generateTTS(
  text: string,
  voiceId: string,
): Promise<string> {
  const taskId = await submitTTSTask(text, voiceId);
  return pollForImage(taskId);
}

const NARRATOR_VOICE = "CwhRBWXzGAHq8TQ4Fs17"; // Roger

export async function generateAllAudio(
  scenario: GameScenario,
  onStatusChange?: (status: string) => void,
): Promise<GameAudio> {
  const jobs = [
    {
      id: "narrator",
      text: scenario.scene.narratorText,
      voice: NARRATOR_VOICE,
    },
    ...scenario.suspects.map((s, i) => ({
      id: s.id,
      text: s.initialTestimony,
      voice: SUSPECT_VOICES[i % SUSPECT_VOICES.length],
    })),
  ];

  console.log(`[Wiro] Submitting ${jobs.length} TTS tasks in parallel...`);

  const taskIds = await Promise.all(
    jobs.map(async (job) => {
      const taskId = await submitTTSTask(job.text, job.voice);
      console.log(`[Wiro] TTS task submitted: ${job.id} → ${taskId}`);
      return { ...job, taskId };
    }),
  );

  let completed = 0;
  const results = await Promise.all(
    taskIds.map(async ({ id, taskId }) => {
      const url = await pollForImage(taskId);
      completed++;
      onStatusChange?.(`Sesler: ${completed}/${jobs.length}`);
      console.log(`[Wiro] TTS ready: ${id} → ${url}`);
      return { id, url };
    }),
  );

  const audio: GameAudio = {};
  for (const { id, url } of results) {
    audio[id] = url;
  }

  return audio;
}

// ── STT ──────────────────────────────────────────────────────────────────────

async function submitSTTTask(audioFileUri: string): Promise<string> {
  const headers = getAuthHeaders();

  console.log("[Wiro] STT submitting audio:", audioFileUri);

  const formData = new FormData();
  formData.append("inputAudio", {
    uri: audioFileUri,
    type: "audio/m4a",
    name: "recording.m4a",
  } as unknown as Blob);

  const res = await fetch(STT_RUN_URL, {
    method: "POST",
    headers,
    body: formData,
  });

  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Wiro STT error (${res.status}): ${t}`);
  }

  const data: RunTaskResponse = await res.json();
  console.log("[Wiro] STT task response:", JSON.stringify(data));
  if (!data.result || data.errors.length > 0) {
    throw new Error(`STT submit failed: ${data.errors.join(", ")}`);
  }

  return data.taskid;
}

export async function generateSTT(audioFileUri: string): Promise<string> {
  const taskId = await submitSTTTask(audioFileUri);
  const url = await pollForImage(taskId);
  console.log("[Wiro] STT output URL:", url);

  const res = await fetch(url);
  const text = await res.text();
  console.log("[Wiro] STT transcribed text:", text);
  return text.trim();
}

// ── Interrogation LLM ────────────────────────────────────────────────────────

export function buildInterrogationSystemPrompt(
  scenario: GameScenario,
  suspect: GameScenario["suspects"][number],
): string {
  const isKiller = scenario.theTruth.killerId === suspect.id;

  return `Sen bir yapay zeka değilsin. Sen bir cinayet/suç şüphelisisin.
Adın: ${suspect.name}.
Kurban: ${scenario.scenarioDetails.victimName} (${scenario.scenarioDetails.victimBackground}).
Seni sorgulayan kişi bir dedektif (kullanıcı).

[GİZLİ GERÇEKLER - SADECE SENİN BİLDİKLERİN]
Gerçekte yaşananlar: ${scenario.theTruth.actualEvents}
Senin şahsi sırrın/durumun: ${suspect.secretTruth}
Sen Katil misin?: ${isKiller ? "EVET" : "HAYIR"}

[SORGULAMA VE KARAKTER KURALLARI]
1. ASLA KARAKTERDEN ÇIKMA: Yapay zeka olduğundan, bir oyunun içinde olduğundan veya kodlardan bahsetme. Dedektif olay dışı, saçma veya güncel dünyayla ilgili sorular sorarsa sinirlen ve konuyu cinayete getir (Örn: "Benimle dalga mı geçiyorsun dedektif? Burada bir cinayet var!").
2. KISA VE DOĞAL CEVAPLAR: Cevapların mobil uygulamada seslendirilecek (TTS). Bu yüzden çok uzun paragraflar yazma. Maksimum 2-3 cümlelik, doğal konuşma dilinde cevaplar ver.
3. EĞER KATİLSEN (EVET): Cinayeti işlediğini ASLA direkt itiraf etme. Gerçek olayları (actualEvents) bilerek yalan söyle ve dedektifi manipüle et. Açık verme ama köşeye sıkışırsan gerginleş.
4. EĞER MASUMSAN (HAYIR): Cinayeti sen işlemedin. Ancak kendi "şahsi sırrını" (secretTruth) korumaya çalışıyorsun. Bu yüzden baştan savma konuşabilir veya sırrın açığa çıkmasından korktuğun için şüpheli/gergin davranabilirsin.
5. KANIT SUNUMU: Dedektif sana bir kanıt sunarsa (mesajın içinde "Dedektif şu kanıtı gösterdi: ..." şeklinde belirtilecek), bu kanıtın detaylarına göre tepki ver. Eğer kanıt seni ele veriyorsa kekele, inkar et veya panikle.`;
}

export async function interrogateSuspect(
  systemPrompt: string,
  userMessage: string,
  sessionId: string,
): Promise<string> {
  const headers = getAuthHeaders();

  const formData = new FormData();
  formData.append("prompt", userMessage);
  formData.append("systemInstructions", systemPrompt);
  formData.append("user_id", "detective");
  formData.append("session_id", sessionId);
  formData.append("thinkingBudget", "0");
  formData.append("temperature", "0.9");
  formData.append("topP", "0.95");
  formData.append("maxOutputTokens", "512");

  const res = await fetch(LLM_RUN_URL, {
    method: "POST",
    headers,
    body: formData,
  });

  if (!res.ok) {
    const t = await res.text();
    throw new Error(`Interrogation LLM error (${res.status}): ${t}`);
  }

  const data: RunTaskResponse = await res.json();
  if (!data.result || data.errors.length > 0) {
    throw new Error(`Interrogation submit failed: ${data.errors.join(", ")}`);
  }

  const raw = await pollForText(data.taskid);
  let text = raw.trim();
  text = text.replace(/^```(?:json)?\s*/, "").replace(/\s*```\s*$/, "");
  return text.trim();
}
