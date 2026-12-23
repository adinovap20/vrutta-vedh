"use strict";

const SERVER_INSTRUCTIONS = [
  "You are connected to vrutta-vedh-ghazal-mcp, a deterministic Marathi prosody and ghazal verification server.",
  "NEVER guess Marathi Laghu-Guru (ल/गा) weights, akshara counts, yati boundaries, or qafiya-radif compatibility from memory.",
  "Mandatory workflow when writing a Marathi ghazal:",
  "1. Choose a bahar using `list_ghazal_bahars` and inspect its exact slot blueprint with `get_bahar_guide`.",
  "2. Choose a radif (or empty for ghair-muraddaf) and candidate qafiya words, then verify them against the bahar using `check_qafiya_radif`.",
  "3. Check word weights with `analyze_word_prosody` while drafting, and verify EACH misra (line) with `check_misra` before moving to the next line.",
  "4. Run `validate_ghazal` on the complete ghazal and resolve all errors and structural warnings before presenting the final ghazal to the user.",
].join("\n");

const RULES_MARKDOWN = `# मराठी गझल लेखन व छंदशास्त्र मार्गदर्शिका (vrutta-vedh)

AI कडून मराठी गझल लिहिताना होणाऱ्या नेहमीच्या चुका टाळण्यासाठी हे काटेकोर नियम पाळा.

---

## १. लघु–गुरु (ल / गा) नियम

- **लघु (ल = १ मात्रा):**
  - ह्रस्व स्वर: अ, इ, उ, ऋ, ऌ
  - ह्रस्व स्वरचिन्हे असलेली व्यंजने: क, कि, कु, कृ
  - टीप: मराठीत शब्दाच्या शेवटी हलंत नसलेले अक्षर (उदा. 'मन' मधील 'न') १ लघु मानले जाते, मात्र उच्चारानुसार हिंदी/संस्कृत शब्दांत काळजी घ्यावी.
- **गुरु (गा = २ मात्रा):**
  - दीर्घ स्वर व मात्राचिन्हे: आ (ा), ई (ी), ऊ (ू), ए (े), ऐ (ै), ओ (ो), औ (ौ), ॲ (ॅ), ऑ (ॉ)
  - **अनुस्वार (अं)** व **विसर्ग (अः):** उदा. *अंतर* = अं(गा) त(ल) र(ल); *दुःख* = दुः(गा) ख(ल).
  - **हलंत शेवट:** उदा. *भगवान्* = भ(ल) ग(ल) वान्(गा).
- **जोडाक्षर आघात (Jodakshara Āghāta):**
  - लघु अक्षरानंतर **तीव्र जोडाक्षर** आल्यास आधीच्या लघु अक्षरावर आघात पडून ते **गुरु** होते: उदा. *सत्य* = सत्(गा) य(ल), *स्वप्न* = स्वप्(गा) न(ल).
  - शब्दाच्या सुरुवातीचे जोडाक्षर स्वतः गुरु होत नाही (त्याच्या आधी अक्षर नसते): उदा. *प्रेम* = प्रे(गा, कारण 'े') म(ल); *प्रणय* = प्र(ल) ण(ल) य(ल).
  - **मृदू जोडाक्षर (म्ह, न्ह, ल्ह, व्ह, ऱ्ह):** यांवर सहसा आघात होत नाही: उदा. *तुम्ही* = तु(ल) म्ही(गा).
  - **पदान्त आघात:** दोन शब्दांच्या सीमेवर पुढच्या शब्दाच्या सुरुवातीला जोडाक्षर असेल तर क्वचित मागच्या शब्दाचे शेवटचे लघु अक्षर गुरु धरले जाते — गझलेत शक्यतो असे कृत्रिम आघात टाळावेत.
- **पादान्त गुरु (ओळीच्या शेवटचे अक्षर):** अनेक बहरांत ओळीच्या शेवटच्या अक्षरास लघु–गुरु सवलत असते, परंतु रदीफ व काफिया असलेल्या सम ओळींत सर्वत्र समान वजन ठेवणे उत्तम.

---

## २. गझलेची रचना (Structure of a Ghazal)

- **मिसरा (Misra):** गझलेची एक ओळ.
- **शेर (Sher):** दोन ओळींचे (दोन मिसऱ्यांचे) एक कडवे. गझलेत सहसा ५ ते ७ शेर (१० ते १४ ओळी) असतात; नेहमी **सम (even)** ओळी असतात.
  - पहिल्या ओळीला **उला मिसरा** (Ula) आणि दुसऱ्या ओळीला **सानी मिसरा** (Sani) म्हणतात.
- **मतला (Matla):** गझलेचा पहिला शेर. मतल्याच्या **दोन्ही ओळींत** (ओळ १ व ओळ २) शेवटी **काफिया + रदीफ** असणे बंधनकारक आहे.
- **पुढील शेर (ओळ ३ पासून पुढे):**
  - **विषम ओळी (३, ५, ७... / Ula):** मोकळ्या असतात — या ओळींच्या शेवटी काफिया किंवा रदीफ **येऊ नये** (प्रत्येक ओळ रदीफवर संपवणे ही AI ची सर्वात मोठी चूक आहे!).
  - **सम ओळी (४, ६, ८... / Sani):** यांच्या शेवटी **काफिया + रदीफ** असणे बंधनकारक आहे.
- **रदीफ (Radif):** प्रत्येक यमकबद्ध ओळीच्या अगदी शेवटी जसाच्या तसा (अक्षरशः समान) येणारा शब्द किंवा शब्दसमूह (उदा. *"आता मला"*, *"झाले आहे"*). रदीफ नसलेल्या गझलेला *गैर-मुरद्दफ* म्हणतात.
- **काफिया (Qafiya):** रदीफच्या लगेच आधी येणारा यमकबद्ध शब्द (उदा. *रात / बात / वात / हात* यांमधील **-आत**).
  - प्रत्येक शेरात **नवीन काफिया शब्द** वापरावा; एकाच काफिया शब्दाची पुनरावृत्ती (ऐब-ए-तकरार) टाळावी.
  - केवळ शेवटचा स्वर जुळवणे (*नदी / कधी / तरी* — फक्त 'ई') हा कच्चा काफिया मानला जातो; व्यंजन + स्वर (*नदी / सदी / कधी* नव्हे तर *नदी / सदी / मदी* किंवा *आत / बात / वात*) असा भक्कम काफिया निवडावा.
- **मकता (Maqta) व तखल्लुस (Takhallus):** गझलेच्या शेवटच्या शेरात कवी आपले टोपणनाव (*तखल्लुस*) गुंफतो, तेव्हा त्या शेराला मकता म्हणतात.
- **यति (Yati):** काही बहरांत ठरलेल्या अक्षरावर (उदा. ७व्या अक्षरावर) नैसर्गिक विराम/शब्दसमाप्ती आवश्यक असते. यतिस्थानावर शब्द तुटल्यास **यतिभंग** होतो.

---

## ३. AI ने टाळावयाच्या प्रमुख चुका (Anti-Hallucination Checklist)

1. बहरची अक्षरसंख्या व लघु–गुरु क्रम तोंडी मोजू नका — \`get_bahar_guide\` आणि \`analyze_word_prosody\` वापरा.
2. जोडाक्षरांमुळे आधीचे लघु अक्षर गुरु होते हे विसरू नका (उदा. 'रस्ता' = रस्(गा) ता(गा), ल-गा नव्हे!).
3. अनुस्वार असलेले अक्षर नेहमी गुरु असते (उदा. 'रंग' = गा-ल).
4. मतल्यानंतर विषम ओळींवर (३, ५, ७...) रदीफ लावू नका.
5. काफिया शब्द एकाच शेरात किंवा वेगवेगळ्या शेरांत पुन्हा वापरू नका.
6. प्रत्येक ओळ लिहिल्यावर \`check_misra\` व संपूर्ण गझल झाल्यावर \`validate_ghazal\` चालवून १००% खात्री करा.
`;

function buildWriteGhazalPrompt({ topic, bahar, radif, shers, takhallus }) {
  const sherCount = Number.isInteger(Number(shers)) && Number(shers) >= 2 ? Number(shers) : 5;
  const lines = [
    `Write an authentic, metrically verified Marathi ghazal on the theme: "${topic}".`,
    `Target length: ${sherCount} shers (${sherCount * 2} lines total, including the Matla).`,
  ];

  if (bahar) {
    lines.push(`Preferred Bahar: "${bahar}".`);
  } else {
    lines.push("No bahar was specified — pick a musical, well-known Marathi ghazal bahar (for example `ramal_musamman_mahzuf`, `hazaj_musamman_salim`, `hazaj_musamman_mahzuf`, or `mutaqarib_musamman_salim`).");
  }

  if (radif !== undefined && radif !== "") {
    lines.push(`Preferred Radif: "${radif}".`);
  } else if (radif === "") {
    lines.push("Write a ghair-muraddaf ghazal (no radif; qafiya at the end of rhyming lines).");
  }

  if (takhallus) {
    lines.push(`Include the pen name (takhallus) "${takhallus}" naturally in the final sher (Maqta).`);
  }

  lines.push(
    "",
    "Follow this strict tool-verified workflow (do NOT skip steps or guess weights):",
    "1. Call `list_ghazal_bahars` (if needed) and `get_bahar_guide` for the chosen bahar so you have the exact slot-by-slot ल/गा pattern and yati rules.",
    `2. Pick a Radif and ${sherCount + 1} distinct Qafiya words (1 for Matla line 1, 1 for Matla line 2, and ${sherCount - 1} for the even lines of the remaining shers). Call \`check_qafiya_radif\` with the bahar to confirm that every qafiya rhymes strongly and matches the end of the bahar.`,
    "3. Draft each misra carefully using `analyze_word_prosody` for any word whose weight or āghāta is uncertain, then call `check_misra` on EVERY line (`line_role`: `matla_1`, `matla_2`, `ula`, or `sani`) until it passes with zero slot mismatches and zero yati breaks.",
    "   - Remember: odd lines after the Matla (`ula`, i.e., lines 3, 5, 7...) MUST NOT end with the radif or qafiya.",
    "4. Once all lines are drafted, call `validate_ghazal` on the full ghazal text. If `valid` is false or any error/warning remains, fix those exact lines and re-run `validate_ghazal`.",
    "5. Present the final Marathi ghazal along with the verified Bahar name, Radif, Qafiyas, and brief Marathi meaning/appreciation."
  );

  return lines.join("\n");
}

function buildFixGhazalPrompt({ draft, bahar }) {
  const lines = [
    "Audit and repair the following Marathi ghazal draft so that every line strictly obeys its Bahar (vazan), Yati, Matla, Radif, and Qafiya rules:",
    "",
    "```text",
    draft,
    "```",
    "",
    "Required steps:",
    `1. Call \`validate_ghazal\` on the draft${bahar ? ` with bahar="${bahar}"` : " (let it detect the closest bahar or pass the intended bahar)"}.`,
    "2. Inspect the reported `meterAudit.lineResults` (slot diffs, yati breaks) and `structureAudit` (matla, radif consistency, qafiya rhyme quality, duplicate qafiyas, odd-line radif repetition).",
    "3. Call `get_bahar_guide` for the target bahar and `analyze_word_prosody` for replacement words.",
    "4. Rewrite only the lines that fail (preserving the poet's imagery and voice wherever possible), verifying each changed line with `check_misra`.",
    "5. Run `validate_ghazal` on the revised ghazal until `valid: true` with zero errors, then explain what was fixed in Marathi/English."
  ];
  return lines.join("\n");
}

module.exports = {
  SERVER_INSTRUCTIONS,
  RULES_MARKDOWN,
  buildWriteGhazalPrompt,
  buildFixGhazalPrompt,
};
