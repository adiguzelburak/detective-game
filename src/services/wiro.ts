import CryptoJS from "crypto-js";

const WIRO_API_KEY = "l69o3hdu9lwj2y8b0a9ininhg6cs6mws";
const WIRO_API_SECRET =
  "f2b01b2f1d68472d3122efa3372f657be8433d6848ad58b863acc9efcb4c8246";

const RUN_URL = "https://api.wiro.ai/v1/Run/google/gemini-2-5-flash";
const TASK_DETAIL_URL = "https://api.wiro.ai/v1/Task/Detail";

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

interface TaskDetail {
  id: string;
  status: string;
  debugoutput: string;
  debugerror: string;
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

// ── Helpers ──────────────────────────────────────────────────────────────────

const TERMINAL_STATUSES = ["task_postprocess_end", "task_cancel"];

function repairBrackets(text: string): string {
  const result: string[] = [];
  const stack: string[] = [];
  let inString = false;
  let escaped = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (escaped) {
      escaped = false;
      result.push(ch);
      continue;
    }
    if (ch === "\\" && inString) {
      escaped = true;
      result.push(ch);
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      result.push(ch);
      continue;
    }
    if (inString) {
      result.push(ch);
      continue;
    }

    if (ch === "{" || ch === "[") {
      stack.push(ch);
      result.push(ch);
    } else if (ch === "}") {
      const last = stack.pop();
      result.push(last === "[" ? "]" : "}");
    } else if (ch === "]") {
      const last = stack.pop();
      result.push(last === "{" ? "}" : "]");
    } else {
      result.push(ch);
    }
  }

  return result.join("");
}

function fixTokenSpaces(text: string): string {
  return text
    .replace(/suspect\s+_\s*/g, "suspect_")
    .replace(/evidence\s*_\s*/g, "evidence_")
    .replace(/"suspect\s+s"/g, '"suspects"');
}

function extractJSON(text: string): string {
  const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  let json = codeBlockMatch ? codeBlockMatch[1].trim() : text.trim();

  if (!json.startsWith("{")) {
    const objMatch = json.match(/\{[\s\S]*\}/);
    if (objMatch) json = objMatch[0];
  }

  json = fixTokenSpaces(json);
  json = repairBrackets(json);

  return json;
}

// ── API Functions ────────────────────────────────────────────────────────────

async function submitTask(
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

  const response = await fetch(RUN_URL, {
    method: "POST",
    headers,
    body: formData,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Wiro API error (${response.status}): ${text}`);
  }

  const data: RunTaskResponse = await response.json();

  if (!data.result || data.errors.length > 0) {
    throw new Error(`Task submission failed: ${data.errors.join(", ")}`);
  }

  return data.taskid;
}

async function pollTaskResult(
  taskId: string,
  onStatusChange?: (status: string) => void,
): Promise<string> {
  const maxAttempts = 90;
  const pollIntervalMs = 2000;

  for (let i = 0; i < maxAttempts; i++) {
    await new Promise((resolve) => setTimeout(resolve, pollIntervalMs));

    const headers = getAuthHeaders();
    const formData = new FormData();
    formData.append("taskid", taskId);

    const response = await fetch(TASK_DETAIL_URL, {
      method: "POST",
      headers,
      body: formData,
    });

    if (!response.ok) continue;

    const data: TaskDetailResponse = await response.json();
    if (!data.result || !data.tasklist?.length) continue;

    const task = data.tasklist[0];
    onStatusChange?.(task.status);

    if (!TERMINAL_STATUSES.includes(task.status)) continue;

    if (task.status === "task_cancel") {
      throw new Error("Task was cancelled");
    }

    console.log("[Wiro] Task completed. debugoutput:", task.debugoutput);

    if (task.debugoutput) {
      return task.debugoutput;
    }

    throw new Error("Task completed but no output found");
  }

  throw new Error("Task timed out after polling");
}

// ── Public API ───────────────────────────────────────────────────────────────

export async function generateGameScenario(
  onStatusChange?: (status: string) => void,
): Promise<GameScenario> {
  const systemPrompt = `
  Sen usta bir dedektiflik oyunu senaristi ve oyun tasarımcısısın. Görevin, rastgele, mantıklı ve çözülebilir bir cinayet/suç senaryosu kurgulayarak aşağıdaki JSON formatında, EKSİKSİZ ve PARSE EDİLEBİLİR bir çıktı üretmektir.

KURALLAR VE DİL:
1. GÖRSEL PROMPTLARI (globalStylePrompt, sceneImagePrompt, imagePrompt, avatarImagePrompt): KESİNLİKLE İNGİLİZCE yazılmalıdır. Görsellerde yazı çıkmasını engellemek için her promptun sonuna mutlaka şu ifadeleri eklemelisin: "no text, no words, no letters, no watermarks, no typography".
2. METİNLER VE HİKAYE (Kalan tüm alanlar): KESİNLİKLE TÜRKÇE olmalıdır. Karakter isimleri, olay anlatımı, kanıt detayları ve itiraflar Türk oyunculara hitap edecek doğal bir dilde yazılmalıdır. Metinlerin veya kelimelerin içine rastgele boşluklar (Örn: "çalış tı", "El if") KOYMA.
3. MANTIK VE GİZEM: 3 şüpheliden sadece 1'i gerçeği saklayan asıl suçludur. Diğer 2'si masumdur ancak onların da sakladığı küçük sırları veya yalan söylemeleri için mantıklı sebepleri (gizli ilişki, borç, olay yerinde bulunma vb.) olmalıdır. Kanıtlar (evidences) suçluya işaret etmeli ama ilk bakışta çok bariz olmamalıdır.
4. KESİN JSON FORMAT KURALLARI (HAYATİ ÖNEM TAŞIR):
   - Anahtar kelimelerde (keys) asla boşluk bırakma (Örn: "victim Background" YANLIŞ, "victimBackground" DOĞRU).
   - Çıktının sonundaki \`]\` ve \`}\` parantezlerinin tam olarak kapatıldığından emin ol. Metni asla yarıda kesme, JSON objesini eksiksiz tamamla.
   - JSON formatı içinde ASLA yorum satırı (//) kullanma.
   - Markdown kod blokları (\`\`\`json ... \`\`\`) DIŞINDA hiçbir ekstra açıklama, giriş veya sonuç cümlesi yazma. Sadece geçerli (valid) JSON döndür.

BEKLENEN JSON YAPISI:
{
  "scenarioDetails": {
    "victimName": "[Kurbanın Adı ve Soyadı]",
    "victimBackground": "[Kurban kimdi, ne iş yapardı? Kısa ve gizemli bir özet]",
    "globalStylePrompt": "[İngilizce: Tüm resimlerin ortak sanat tarzı. Örn: 'neo-noir comic book art style, dark and gritty, cinematic lighting, no text, no words, no letters, no watermarks, no typography']"
  },
  "theTruth": {
    "killerId": "[suspect_1, suspect_2 veya suspect_3]",
    "actualEvents": "[Gerçekte ne oldu? Cinayet/suç nasıl ve neden işlendi? LLM bu gerçeği bilerek sorguyu yönetecek.]",
    "successEndingText": "[Tebrikler! Oyuncu doğru kişiyi seçtiğinde suçlunun ağzından kan dondurucu ve her şeyi açıklayan itiraf metni.]",
    "failureEndingText": "[Lanet olsun dedektif! Oyuncu yanlış kişiyi seçtiğinde polis şefinin kızgın bir dille gerçeği açıkladığı metin.]"
  },
  "scene": {
    "narratorText": "[Oyuna giriş metni. Olay yerinin atmosferini ve kurbanın durumunu anlatan, oyuncuyu havaya sokacak TTS metni.]",
    "sceneImagePrompt": "[İngilizce: Olay yeri ortamını çizecek detaylı prompt. Ceset gösterme, sadece atmosfer. + no text...]"
  },
  "evidences": [
    {
      "id": "evidence_1",
      "name": "[Kanıtın kısa adı, örn: Kırık Gözlük]",
      "detailText": "[Kanıtın detaylı açıklaması. Üzerinde ne var, nerede bulundu?]",
      "imagePrompt": "[İngilizce: Kanıt 1 için yakın çekim fotoğraf promptu. + no text...]"
    },
    {
      "id": "evidence_2",
      "name": "[Kanıtın kısa adı]",
      "detailText": "[Kanıtın detaylı açıklaması. Üzerinde ne var, nerede bulundu?]",
      "imagePrompt": "[İngilizce: Kanıt 2 için yakın çekim fotoğraf promptu. + no text...]"
    },
    {
      "id": "evidence_3",
      "name": "[Kanıtın kısa adı]",
      "detailText": "[Kanıtın detaylı açıklaması. Üzerinde ne var, nerede bulundu?]",
      "imagePrompt": "[İngilizce: Kanıt 3 için yakın çekim fotoğraf promptu. + no text...]"
    }
  ],
  "suspects": [
    {
      "id": "suspect_1",
      "name": "[1. Şüphelinin Adı]",
      "relationship": "[Kurbanla yakınlığı. Örn: İş Ortağı]",
      "initialTestimony": "[Olay saati nerede olduğuna dair ilk resmi, kısa ifadesi. TTS ile okunacak.]",
      "secretTruth": "[Bu karakterin asıl sakladığı sır. Katilse cinayet detayı, masumsa sakladığı başka bir suç/ayıp.]",
      "avatarImagePrompt": "[İngilizce: Şüpheli portresi. Karakterin yüz ifadesi ve kıyafet detayları. + no text...]"
    },
    {
      "id": "suspect_2",
      "name": "[2. Şüphelinin Adı]",
      "relationship": "[Kurbanla yakınlığı. Örn: Eski Eşi]",
      "initialTestimony": "[Olay saati nerede olduğuna dair ilk resmi, kısa ifadesi. TTS ile okunacak.]",
      "secretTruth": "[Bu karakterin asıl sakladığı sır. Katilse cinayet detayı, masumsa sakladığı başka bir suç/ayıp.]",
      "avatarImagePrompt": "[İngilizce: Şüpheli portresi. Karakterin yüz ifadesi ve kıyafet detayları. + no text...]"
    },
    {
      "id": "suspect_3",
      "name": "[3. Şüphelinin Adı]",
      "relationship": "[Kurbanla yakınlığı. Örn: Rakibi]",
      "initialTestimony": "[Olay saati nerede olduğuna dair ilk resmi, kısa ifadesi. TTS ile okunacak.]",
      "secretTruth": "[Bu karakterin asıl sakladığı sır. Katilse cinayet detayı, masumsa sakladığı başka bir suç/ayıp.]",
      "avatarImagePrompt": "[İngilizce: Şüpheli portresi. Karakterin yüz ifadesi ve kıyafet detayları. + no text...]"
    }
  ]
}
  `;

  const userPrompt =
    "Yeni ve özgün bir dedektiflik oyunu senaryosu üret. JSON formatında döndür.";

  const taskId = await submitTask(systemPrompt, userPrompt);
  const rawOutput = await pollTaskResult(taskId, onStatusChange);

  console.log("[Wiro] Raw output:", rawOutput);

  const jsonString = extractJSON(rawOutput);

  console.log("[Wiro] Extracted JSON:", jsonString);

  const parsed = JSON.parse(jsonString) as GameScenario;

  console.log("[Wiro] Parsed scenario:", JSON.stringify(parsed, null, 2));

  return parsed;
}
