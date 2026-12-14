// Bangla / English for the whole app.
// T("English text with {name}", { name }) returns the Bangla version when the app is in Bangla, else the English.
// Keys are the English text itself, so a missing translation falls back to English (and is listed in missing()).
// Static page text is translated by applyStatic(), which walks the page's text nodes and attributes.

const LS = "bb-lang";
export let lang = document.documentElement.lang === "bn" ? "bn" : "en";
export const isBn = () => lang === "bn";
const MISS = new Set();
export const missing = () => [...MISS];

export function setLang(l) {
  lang = l === "bn" ? "bn" : "en";
  document.documentElement.lang = lang;
  try { localStorage.setItem(LS, lang); } catch { /* storage blocked: the choice lasts for this visit */ }
}

export function T(s, v) {
  let out = s;
  if (lang === "bn") { if (BN[s] != null) out = BN[s]; else MISS.add(s); }
  return v ? out.replace(/\{(\w+)\}/g, (_, k) => (v[k] ?? "")) : out;
}

// ---------- numbers and dates ----------
const loc = () => (lang === "bn" ? "bn-BD" : "en-US");
export const n0 = (x) => Math.round(x).toLocaleString(loc());
export const n1 = (x) => (Math.round(x * 10) / 10).toLocaleString(loc(), { maximumFractionDigits: 1 });
export const nf = (x, d) => (+x).toLocaleString(loc(), { minimumFractionDigits: d, maximumFractionDigits: d });
export const kwhS = (x) => (x < 1 ? nf(x, 2) : n1(x));
const BD = "০১২৩৪৫৬৭৮৯";
export const digits = (s) => (lang === "bn" ? String(s).replace(/[0-9]/g, (c) => BD[c]) : String(s));
export const fmtDate = (iso) => {
  const [y, m, d] = String(iso).split("-").map(Number);
  return y ? new Date(y, m - 1, d).toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { day: "numeric", month: "short" }) : "";
};
export const weekday = (iso) => new Date(iso + "T12:00:00").toLocaleDateString(lang === "bn" ? "bn-BD" : "en-GB", { weekday: "short" });

// ---------- names: appliances (catalog) and districts ----------
const APPL = {
  "Ceiling fan": "সিলিং ফ্যান", "Poultry shed lights": "পোলট্রি শেডের বাতি", "Air compressor": "এয়ার কম্প্রেসর", "Computer": "কম্পিউটার",
  "Display fridge": "ডিসপ্লে ফ্রিজ", "Refrigerator": "ফ্রিজ", "Inverter AC, 1.5 ton": "ইনভার্টার এসি, ১.৫ টন", "Iron": "ইস্ত্রি",
  "Irrigation pump": "সেচ পাম্প", "LED light": "এলইডি বাতি", "Motor, 5 HP": "মোটর, ৫ এইচপি", "Rice cooker": "রাইস কুকার",
  "Router and POS": "রাউটার ও পস মেশিন", "Split AC, 1.5 ton": "স্প্লিট এসি, ১.৫ টন", "Split AC, 1 ton": "স্প্লিট এসি, ১ টন",
  "Tube light": "টিউব লাইট", "LED TV": "এলইডি টিভি", "Washing machine": "ওয়াশিং মেশিন", "Water pump (home)": "পানির পাম্প (বাসা)",
  "My appliance": "আমার যন্ত্র", "Other": "অন্যান্য",
};
const APPL_LC = Object.fromEntries(Object.entries(APPL).map(([k, v]) => [k.toLowerCase(), v]));
const APPL_REV = Object.fromEntries(Object.entries(APPL).map(([k, v]) => [v, k]));
// Shown name of an appliance; names the user typed themselves stay as typed.
export const appl = (name) => (lang === "bn" ? APPL_LC[String(name).toLowerCase()] ?? name : name);
// Name to store: a translated catalog name goes back to its English catalog name.
export const applStore = (shown) => APPL_REV[shown] ?? shown;

const DIST = {
  Dhaka: "ঢাকা", Faridpur: "ফরিদপুর", Gazipur: "গাজীপুর", Gopalganj: "গোপালগঞ্জ", Kishoreganj: "কিশোরগঞ্জ", Madaripur: "মাদারীপুর",
  Manikganj: "মানিকগঞ্জ", Munshiganj: "মুন্সীগঞ্জ", Narayanganj: "নারায়ণগঞ্জ", Narsingdi: "নরসিংদী", Rajbari: "রাজবাড়ী", Shariatpur: "শরীয়তপুর",
  Tangail: "টাঙ্গাইল", Bandarban: "বান্দরবান", Brahmanbaria: "ব্রাহ্মণবাড়িয়া", Chandpur: "চাঁদপুর", Chattogram: "চট্টগ্রাম",
  "Cox's Bazar": "কক্সবাজার", Cumilla: "কুমিল্লা", Feni: "ফেনী", Khagrachhari: "খাগড়াছড়ি", Lakshmipur: "লক্ষ্মীপুর", Noakhali: "নোয়াখালী",
  Rangamati: "রাঙ্গামাটি", Bogura: "বগুড়া", "Chapai Nawabganj": "চাঁপাইনবাবগঞ্জ", Joypurhat: "জয়পুরহাট", Naogaon: "নওগাঁ", Natore: "নাটোর",
  Pabna: "পাবনা", Rajshahi: "রাজশাহী", Sirajganj: "সিরাজগঞ্জ", Bagerhat: "বাগেরহাট", Chuadanga: "চুয়াডাঙ্গা", Jashore: "যশোর",
  Jhenaidah: "ঝিনাইদহ", Khulna: "খুলনা", Kushtia: "কুষ্টিয়া", Magura: "মাগুরা", Meherpur: "মেহেরপুর", Narail: "নড়াইল", Satkhira: "সাতক্ষীরা",
  Barguna: "বরগুনা", Barishal: "বরিশাল", Bhola: "ভোলা", Jhalokathi: "ঝালকাঠি", Patuakhali: "পটুয়াখালী", Pirojpur: "পিরোজপুর",
  Habiganj: "হবিগঞ্জ", Moulvibazar: "মৌলভীবাজার", Sunamganj: "সুনামগঞ্জ", Sylhet: "সিলেট", Dinajpur: "দিনাজপুর", Gaibandha: "গাইবান্ধা",
  Kurigram: "কুড়িগ্রাম", Lalmonirhat: "লালমনিরহাট", Nilphamari: "নীলফামারী", Panchagarh: "পঞ্চগড়", Rangpur: "রংপুর", Thakurgaon: "ঠাকুরগাঁও",
  Jamalpur: "জামালপুর", Mymensingh: "ময়মনসিংহ", Netrokona: "নেত্রকোনা", Sherpur: "শেরপুর",
};
export const dist = (d) => (lang === "bn" ? DIST[d] ?? d : d);
// "Mirpur, Dhaka" -> "Mirpur, ঢাকা" (the upazila is what the user typed)
export const place = (s) => (lang === "bn" ? String(s ?? "").replace(/[A-Z][A-Za-z' ]+/g, (w) => DIST[w.trim()] ?? w) : String(s ?? ""));

// ---------- text that comes from the calculation engine (shared/energy.js) ----------
export function actionLabel(label) {
  if (lang !== "bn") return label;
  let m;
  if ((m = label.match(/^Keep the (.+) off tonight \(fans are enough\)$/))) return T("Keep the {x} off tonight (fans are enough)", { x: appl(m[1]) });
  if ((m = label.match(/^Set the (.+) 2°C warmer \(26°C\) from 7 to 11 PM$/))) return T("Set the {x} 2°C warmer (26°C) from 7 to 11 PM", { x: appl(m[1]) });
  if ((m = label.match(/^Run the (.+) after 11 PM$/))) return T("Run the {x} after 11 PM", { x: appl(m[1]) });
  return T(label);
}
export function tipText(text) {
  if (lang !== "bn") return text;
  const m = text.match(/^Run the (.+) at midday instead of the evening peak\.$/);
  if (m) return T("Run the {x} at midday instead of the evening peak.", { x: m[1].split(" and ").map(appl).join(" ও ") });
  return T(text);
}

// ---------- static page text ----------
const ORIG = new WeakMap();
const DYN = "[data-dyn]";
export function applyStatic(root = document.body) {
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (!n.nodeValue.trim() || n.parentElement?.closest(DYN + ",script,style") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
  });
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!ORIG.has(n)) ORIG.set(n, n.nodeValue);
    const o = ORIG.get(n), key = o.trim();
    n.nodeValue = o.replace(key, T(key));
  }
  for (const attr of ["placeholder", "aria-label", "alt", "title"]) {
    root.querySelectorAll(`[${attr}]`).forEach((el) => {
      if (el.closest(DYN)) return;
      const k = `en${attr.replace(/[^a-z]/g, "")}`;
      if (el.dataset[k] == null) el.dataset[k] = el.getAttribute(attr);
      el.setAttribute(attr, T(el.dataset[k]));
    });
  }
  document.title = T("Bill Bachao");
}

// ---------- Bangla ----------
const BN = {
  // brand and page
  "Bill Bachao": "বিল বাঁচাও",
  "Energy Brain for Bangladesh": "বাংলাদেশের এনার্জি ব্রেইন",
  "Cut your bill.": "বিল কমান।",
  "Cut the carbon.": "কার্বন কমান।",
  "See where every taka of your electricity goes, flatten the evening peak, and find out what rooftop solar could save you.": "বিদ্যুতের প্রতিটি টাকা কোথায় যায় দেখুন, সন্ধ্যার পিক সময়ের চাপ কমান, আর জেনে নিন ছাদে সোলার বসালে কত টাকা বাঁচবে।",
  "📷 Meter photo": "📷 মিটারের ছবি", "🔔 Bill warnings": "🔔 বিলের সতর্কবার্তা", "☀️ Solar plan": "☀️ সোলার পরিকল্পনা",
  // preferences
  "Language": "ভাষা", "Switch to dark theme": "ডার্ক থিমে যান", "Switch to light theme": "লাইট থিমে যান", "Theme": "থিম",
  // sign up / log in
  "Create your account": "আপনার অ্যাকাউন্ট খুলুন",
  "Your name": "আপনার নাম", "Rina Akter": "রিনা আক্তার",
  "District": "জেলা", "Choose district": "জেলা বেছে নিন", "{d} division": "{d} বিভাগ",
  "Upazila or area": "উপজেলা বা এলাকা", "Mirpur": "মিরপুর",
  "Unique username": "ইউজারনেম (ইংরেজি ছোট অক্ষর, সংখ্যা বা _)",
  "Choose a password": "একটি পাসওয়ার্ড দিন", "At least 8 characters": "কমপক্ষে ৮ অক্ষর",
  "Show": "দেখান", "Hide": "লুকান",
  "🔒 No meter number, phone or email needed. Use your username and password to log in on another phone.": "🔒 মিটার নম্বর, ফোন নম্বর বা ইমেইল লাগবে না। অন্য ফোনে লগ ইন করতে ইউজারনেম আর পাসওয়ার্ড ব্যবহার করুন।",
  "Create account →": "অ্যাকাউন্ট খুলুন →",
  "I already have an account: log in": "আগেই অ্যাকাউন্ট আছে? লগ ইন করুন",
  "Welcome back": "আবার স্বাগতম",
  "Log in with your username and password.": "ইউজারনেম ও পাসওয়ার্ড দিয়ে লগ ইন করুন।",
  "Username": "ইউজারনেম", "Password": "পাসওয়ার্ড", "Log in →": "লগ ইন →",
  "Create a new account instead": "বরং নতুন অ্যাকাউন্ট খুলুন",
  "Password: at least 8 characters.": "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে।",
  "Password: at most 72 characters.": "পাসওয়ার্ড সর্বোচ্চ ৭২ অক্ষরের হতে পারে।",
  "Password must not contain your username.": "পাসওয়ার্ডে আপনার ইউজারনেম রাখা যাবে না।",
  "Choose a less common password.": "আরেকটু কঠিন পাসওয়ার্ড দিন।",
  "Something went wrong. Try again.": "কিছু একটা সমস্যা হয়েছে। আবার চেষ্টা করুন।",
  "Enter your name.": "আপনার নাম লিখুন।",
  "Choose your district and type your upazila or area.": "জেলা বেছে নিন এবং উপজেলা বা এলাকার নাম লিখুন।",
  "Username: 3 to 24 small letters, numbers or _.": "ইউজারনেম: ৩ থেকে ২৪টি ইংরেজি ছোট অক্ষর, সংখ্যা বা _।",
  "Could not start a session. Check your connection.": "শুরু করা গেল না। ইন্টারনেট সংযোগ দেখুন।",
  "Just looking? Open a demo household →": "শুধু দেখতে চান? একটি ডেমো বাসা খুলুন →",
  "This is a demo household. It stays on this device until you log out.": "এটি একটি ডেমো বাসা। লগ আউট না করা পর্যন্ত এটি এই ডিভাইসেই থাকবে।",
  "Log out first to try the demo": "ডেমো দেখতে আগে লগ আউট করুন",
  "Could not start the demo": "ডেমো চালু করা গেল না",
  "Demo household": "ডেমো বাসা",
  "Account created. Please log in.": "অ্যাকাউন্ট খোলা হয়েছে। এবার লগ ইন করুন।",
  "Enter your username and password.": "ইউজারনেম ও পাসওয়ার্ড লিখুন।",
  "Too many tries. Wait a few minutes.": "অনেকবার চেষ্টা হয়েছে। কয়েক মিনিট পর আবার চেষ্টা করুন।",
  "Username or password is wrong.": "ইউজারনেম বা পাসওয়ার্ড ভুল।",
  // server messages (account, ocr-meter, weather, agent)
  "Enter your name": "আপনার নাম লিখুন", "Choose your district and upazila": "জেলা ও উপজেলা বেছে নিন",
  "Username: 3 to 24 letters, numbers or _": "ইউজারনেম: ৩ থেকে ২৪টি অক্ষর, সংখ্যা বা _",
  "That username is taken": "এই ইউজারনেম আগেই নেওয়া হয়েছে", "This device already has an account": "এই ডিভাইসে আগেই একটি অ্যাকাউন্ট আছে",
  "Could not create the profile": "প্রোফাইল তৈরি করা গেল না", "Could not set the password": "পাসওয়ার্ড সেট করা গেল না", "Sign in first": "আগে লগ ইন করুন",
  "No photo received": "কোনো ছবি পাওয়া যায়নি", "Photo too large (max 6 MB)": "ছবিটি অনেক বড় (সর্বোচ্চ ৬ এমবি)",
  "Upload a JPG, PNG or WEBP photo": "JPG, PNG বা WEBP ছবি দিন",
  "The AI model could not read this photo. Please retake it.": "এআই মডেল ছবিটি পড়তে পারেনি। আবার ছবি তুলুন।",
  "Meter reading is not switched on yet (no model key).": "মিটার পড়া এখনও চালু হয়নি (মডেল কী নেই)।",
  "The AI model took too long to read this photo. Please try again.": "ছবিটি পড়তে অনেক সময় লাগছে। আবার চেষ্টা করুন।",
  "The AI reply was not valid JSON; no number is shown. Please retake the photo.": "ছবি থেকে সংখ্যা ঠিকমতো পড়া যায়নি। আবার ছবি তুলুন।",
  "The demo's daily photo limit is reached. Please try again tomorrow.": "আজকের ছবি পড়ার সীমা শেষ। আগামীকাল আবার চেষ্টা করুন।",
  "Usage check failed, please try again": "সমস্যা হয়েছে, আবার চেষ্টা করুন",
  "Weather is not available right now.": "এখন আবহাওয়ার তথ্য পাওয়া যাচ্ছে না।",
  "You reached today's 60 questions. Try again tomorrow.": "আজকের ৬০টি প্রশ্ন শেষ। আগামীকাল আবার জিজ্ঞেস করুন।",
  "The agent's daily limit is reached. Try again tomorrow.": "এজেন্টের আজকের সীমা শেষ। আগামীকাল আবার চেষ্টা করুন।",
  "The agent could not answer right now. Please try again.": "এজেন্ট এখন উত্তর দিতে পারছে না। আবার চেষ্টা করুন।",
  "The agent could not answer. Try again.": "এজেন্ট উত্তর দিতে পারেনি। আবার চেষ্টা করুন।",
  "The agent is not switched on (no model key).": "এজেন্ট এখনও চালু হয়নি।",
  // navigation
  "Dashboard": "ড্যাশবোর্ড", "Read my meter": "মিটার পড়ুন", "Go solar": "সোলার", "Energy agent": "এনার্জি এজেন্ট",
  "Add a meter": "মিটার যোগ করুন", "Account": "অ্যাকাউন্ট", "Home": "হোম", "Solar": "সোলার", "Agent": "এজেন্ট",
  "🔒 Private by design": "🔒 গোপনীয়তা সুরক্ষিত",
  "No meter number, phone or email. Photos are never stored.": "মিটার নম্বর, ফোন বা ইমেইল লাগে না। ছবি কখনও সংরক্ষণ করা হয় না।",
  // dashboard
  "Good": "শুভ", "morning": "সকাল", "afternoon": "অপরাহ্ন", "evening": "সন্ধ্যা",
  "+ Add another meter": "+ আরেকটি মিটার যোগ করুন",
  "{n} meter": "{n}টি মিটার", "{n} meters": "{n}টি মিটার",
  "from your meter readings and appliances": "মিটার রিডিং ও যন্ত্রপাতি থেকে", "estimates from your appliances": "যন্ত্রপাতি থেকে অনুমান",
  "home": "বাসা", "business": "ব্যবসা", "industry": "শিল্প", "agriculture": "কৃষি", "prepaid": "প্রিপেইড", "postpaid": "পোস্টপেইড",
  "Rates not verified": "রেট যাচাই হয়নি",
  "This category's rates are placeholders until checked against a real bill": "আসল বিলের সাথে মেলানোর আগ পর্যন্ত এই ধরনের রেট অনুমাননির্ভর",
  "⚠️ No appliances yet. Add them so we can estimate your use.": "⚠️ এখনও কোনো যন্ত্র যোগ করা হয়নি। যোগ করলে আমরা ব্যবহার অনুমান করতে পারব।",
  "Tk": "৳", "Tk {n}": "৳{n}",
  "projected this month": "এ মাসের সম্ভাব্য বিল", "estimated this month": "এ মাসের আনুমানিক বিল",
  "{n} kWh used so far": "এ পর্যন্ত {n} ইউনিট খরচ", "Next slab at {n} kWh": "পরের স্ল্যাব {n} ইউনিটে",
  "At this pace you'll cross the {t}-unit slab in {d} day.": "এভাবে চললে {d} দিনে {t} ইউনিটের স্ল্যাব পার হবে।",
  "At this pace you'll cross the {t}-unit slab in {d} days.": "এভাবে চললে {d} দিনে {t} ইউনিটের স্ল্যাব পার হবে।",
  "Units above it cost Tk {r}. Use {c} kWh less a day to stay under.": "এর বেশি প্রতি ইউনিট ৳{r}। নিচে থাকতে দিনে {c} ইউনিট কম ব্যবহার করুন।",
  "At {p} kWh a day you stay under the next slab this month. Projected: {n} kWh.": "দিনে {p} ইউনিট হারে এ মাসে পরের স্ল্যাবের নিচেই থাকবেন। সম্ভাব্য: {n} ইউনিট।",
  "📏 From your meter readings: {a} kWh a day. Your appliance list explains {b} kWh a day.": "📏 মিটার রিডিং অনুযায়ী দিনে {a} ইউনিট। আপনার যন্ত্রের তালিকা থেকে দিনে {b} ইউনিটের হিসাব মেলে।",
  "{n} kWh a month": "মাসে {n} ইউনিট",
  "Now Tk {a}/kWh · Tk {b} after {e} kWh ({n} left)": "এখন {a} টাকা/ইউনিট · {e} ইউনিটের পর {b} টাকা ({n} বাকি)",
  "Close to the next slab.": "পরের স্ল্যাবের কাছাকাছি।",
  "You are about {n} kWh under the {e}-unit slab. Units above it cost Tk {r} each.": "{e} ইউনিটের স্ল্যাব থেকে প্রায় {n} ইউনিট নিচে আছেন। এর বেশি প্রতি ইউনিট ৳{r}।",
  "{n} kWh a month at Tk {r} per kWh": "মাসে {n} ইউনিট, প্রতি ইউনিট ৳{r}",
  "📏 Last reading {k} kWh on {d}. Read the meter again tomorrow to see your real daily use.": "📏 শেষ রিডিং {d} তারিখে {k} ইউনিট। আসল দৈনিক ব্যবহার দেখতে আগামীকাল আবার মিটার পড়ুন।",
  "📏 Estimated from your appliances. Read your meter to see your real use.": "📏 যন্ত্রপাতি থেকে অনুমান। আসল ব্যবহার দেখতে মিটার পড়ুন।",
  "💳 Add your current balance to see how many days it lasts.": "💳 ব্যালেন্স কত দিন চলবে দেখতে বর্তমান ব্যালেন্স যোগ করুন।",
  "balance (estimated)": "ব্যালেন্স (আনুমানিক)",
  "About {n} day left": "আনুমানিক {n} দিন বাকি", "About {n} days left": "আনুমানিক {n} দিন বাকি",
  "Tk {n} a day": "দিনে ৳{n}", " (from readings)": " (রিডিং থেকে)",
  "Recharge soon.": "শিগগিরই রিচার্জ করুন।", "Your balance may run out in under 5 days.": "৫ দিনের কম সময়ে ব্যালেন্স শেষ হতে পারে।",
  "Amount, Tk": "টাকার পরিমাণ", "Recharge amount in taka": "রিচার্জের পরিমাণ (টাকা)", "+ Recharge": "+ রিচার্জ",
  "Recharged {d}": "{d} রিচার্জ",
  "kWh a day (meter)": "ইউনিট/দিন (মিটার)", "kWh this month (projected)": "এ মাসে ইউনিট (সম্ভাব্য)", "evening use (appliances)": "সন্ধ্যার ব্যবহার (যন্ত্র)",
  "kWh a day (estimate)": "ইউনিট/দিন (অনুমান)", "kWh a month": "ইউনিট/মাস", "evening use": "সন্ধ্যার ব্যবহার",
  "Easiest saving:": "সবচেয়ে সহজ সাশ্রয়:",
  "run your {x} one hour less a day. That could save about {k} kWh a day, or Tk {t} a month.": "{x} দিনে এক ঘণ্টা কম চালান। এতে দিনে প্রায় {k} ইউনিট, মাসে ৳{t} বাঁচবে।",
  "Where {m}'s electricity goes": "{m}-এর বিদ্যুৎ কোথায় যায়",
  "📷 Read meter": "📷 মিটার পড়ুন", "Edit meter": "মিটার সম্পাদনা",
  "kWh / month": "ইউনিট / মাস", "Share of electricity by appliance": "যন্ত্র অনুযায়ী বিদ্যুতের ভাগ",
  "Could not save the recharge.": "রিচার্জ সংরক্ষণ করা গেল না।",
  // weather and challenge
  "Weather tips": "আবহাওয়ার পরামর্শ", "Loading the forecast for your area…": "আপনার এলাকার পূর্বাভাস আনা হচ্ছে…",
  "{t}°C today": "আজ {t}°সে", "Feels like {f}°C · rain {r}% · {p}": "অনুভূত {f}°সে · বৃষ্টি {r}% · {p}",
  "Saves about {k} kWh.": "প্রায় {k} ইউনিট বাঁচবে।", "Moves about {k} kWh out of the peak.": "প্রায় {k} ইউনিট পিক সময়ের বাইরে যাবে।",
  "No special tip today": "আজ বিশেষ কোনো পরামর্শ নেই", "Normal weather for your appliances.": "আপনার যন্ত্রপাতির জন্য স্বাভাবিক আবহাওয়া।",
  "Today": "আজ", "Tomorrow": "আগামীকাল", "Forecast: Open-Meteo": "পূর্বাভাস: Open-Meteo",
  "Dangerous heat today": "আজ বিপজ্জনক গরম",
  "Keep cooling on, especially for children, elders and anyone unwell. Set the AC to 26 to 27°C, close curtains in the afternoon and drink water.": "শিশু, বয়স্ক ও অসুস্থদের জন্য ঠান্ডা রাখার ব্যবস্থা চালু রাখুন। এসি ২৬ থেকে ২৭°সে-তে রাখুন, বিকেলে পর্দা টেনে দিন আর পানি পান করুন।",
  "Hot afternoon: pre-cool before 5 PM": "গরম বিকেল: ৫টার আগেই ঘর ঠান্ডা করুন",
  "Cool the room before the evening peak, then hold the AC at 26°C with the curtains closed.": "সন্ধ্যার পিকের আগে ঘর ঠান্ডা করে নিন, তারপর পর্দা টেনে এসি ২৬°সে-তে রাখুন।",
  "Cool day: the AC can rest": "ঠান্ডা দিন: এসি বন্ধ রাখা যায়",
  "It stays below 28°C today. Fans or open windows are enough.": "আজ তাপমাত্রা ২৮°সে-এর নিচে থাকবে। ফ্যান বা খোলা জানালাই যথেষ্ট।",
  "Rain today: skip the AC": "আজ বৃষ্টি: এসি লাগবে না",
  "Rain cools the air. Fans on low are enough until the evening.": "বৃষ্টিতে বাতাস ঠান্ডা থাকে। সন্ধ্যা পর্যন্ত কম গতিতে ফ্যানই যথেষ্ট।",
  "Chilly day: fans on low or off": "শীতল দিন: ফ্যান কম গতিতে বা বন্ধ রাখুন",
  "Below 24°C most rooms are comfortable without fans.": "২৪°সে-এর নিচে বেশিরভাগ ঘর ফ্যান ছাড়াই আরামদায়ক।",
  "Sunny day: heavy jobs at midday": "রোদেলা দিন: ভারী কাজ দুপুরে সারুন",
  "Run the {x} at midday instead of the evening peak.": "সন্ধ্যার পিকের বদলে দুপুরে {x} চালান।",
  "Humid day: use dry mode": "আর্দ্র দিন: ড্রাই মোড ব্যবহার করুন",
  "The AC's dry mode with a fan feels cool at a lower power.": "এসির ড্রাই মোড আর ফ্যান মিলে কম বিদ্যুতে আরাম দেয়।",
  "Tonight's challenge": "আজ রাতের চ্যালেঞ্জ", "Add appliances to your meter to join.": "যোগ দিতে মিটারে যন্ত্র যোগ করুন।", "No challenge today.": "আজ কোনো চ্যালেঞ্জ নেই।",
  "Tonight · {a} to {b} PM": "আজ রাত · {a}টা থেকে {b}টা", "Happening now": "এখন চলছে", "Log what you did tonight": "আজ রাতে কী করেছেন লিখে রাখুন",
  "ease the evening peak": "সন্ধ্যার পিক কমান", "✓ Safe to join": "✓ যোগ দেওয়া নিরাপদ", "🥵 Too hot": "🥵 অতিরিক্ত গরম",
  "It feels like {f}°C. Keep cooling on tonight; only the other actions count.": "অনুভূত তাপমাত্রা {f}°সে। আজ রাতে ঠান্ডা রাখার ব্যবস্থা চালু রাখুন; শুধু অন্য কাজগুলো গণনা হবে।",
  "{m} of {t} kWh saved": "{t} ইউনিটের মধ্যে {m} সাশ্রয়", "kWh saved this month": "এ মাসে সাশ্রয়ী ইউনিট", "🎉 Goal reached": "🎉 লক্ষ্য পূরণ",
  "Update tonight's actions": "আজ রাতের কাজ হালনাগাদ করুন", "Join tonight": "আজ রাতে যোগ দিন",
  "points": "পয়েন্ট", "night streak": "টানা রাত", "kWh moved in total": "মোট সরানো ইউনিট",
  "kWh figures are estimates from your appliances.": "ইউনিটের হিসাব আপনার যন্ত্রপাতি থেকে অনুমান।",
  "Could not save tonight's actions.": "আজ রাতের কাজ সংরক্ষণ করা গেল না।",
  "Keep the {x} off tonight (fans are enough)": "আজ রাতে {x} বন্ধ রাখুন (ফ্যানই যথেষ্ট)",
  "Set the {x} 2°C warmer (26°C) from 7 to 11 PM": "সন্ধ্যা ৭টা থেকে রাত ১১টা {x} ২°সে বাড়িয়ে (২৬°সে) রাখুন",
  "Run the {x} after 11 PM": "রাত ১১টার পরে {x} চালান",
  "Switch off lights in empty rooms": "খালি ঘরের বাতি নিভিয়ে দিন", "One hour less TV tonight": "আজ রাতে এক ঘণ্টা কম টিভি",
  "Unplug chargers and standby devices": "চার্জার ও স্ট্যান্ডবাই যন্ত্রের প্লাগ খুলে রাখুন",
  // meter editor
  "Set up your meter": "আপনার মিটার সেট করুন", "Edit {m}": "{m} সম্পাদনা",
  "We estimate your use from your appliances. Meter photos make it exact later.": "আপনার যন্ত্রপাতি থেকে আমরা ব্যবহার অনুমান করি। পরে মিটারের ছবি দিলে হিসাব একদম সঠিক হয়।",
  "Meter name": "মিটারের নাম", "Home meter": "বাসার মিটার", "Shop meter": "দোকানের মিটার", "Billing": "বিলিং", "Prepaid": "প্রিপেইড", "Postpaid": "পোস্টপেইড",
  "🏪 Business · beta": "🏪 ব্যবসা · বেটা", "🏭 Industry · coming soon": "🏭 শিল্প · শীঘ্রই আসছে", "🌾 Agriculture · coming soon": "🌾 কৃষি · শীঘ্রই আসছে", "Coming soon": "শীঘ্রই আসছে",
  "Beta": "বেটা", "Rough estimate · coming soon": "মোটামুটি অনুমান · শীঘ্রই আসছে",
  "Meter rent is not included.": "মিটার ভাড়া ধরা হয়নি।",
  "Demand charge (Tk 42 per kW of sanctioned load, printed on your bill) is not included until you add your sanctioned load. Meter rent is not included.": "ডিমান্ড চার্জ (অনুমোদিত লোডের প্রতি কিলোওয়াটে ৪২ টাকা, আপনার বিলে ছাপা থাকে) ধরা হয়নি; আপনার অনুমোদিত লোড যোগ করলে ধরা হবে। মিটার ভাড়াও ধরা হয়নি।",
  "ⓘ An estimate, not your official bill. Rates follow the BERC order effective {d}. Check your real bill for the exact amount.": "ⓘ এটি অনুমান, আপনার আসল বিল নয়। রেট {d} থেকে কার্যকর বিইআরসি আদেশ অনুযায়ী। সঠিক অঙ্ক আপনার আসল বিলে দেখুন।",
  "ⓘ A rough estimate, not your official bill. These rates are not yet checked against an official order.": "ⓘ মোটামুটি অনুমান, আপনার আসল বিল নয়। এই রেট এখনো সরকারি আদেশের সাথে মেলানো হয়নি।",
  "Category": "ধরন", "🏠 Home": "🏠 বাসা", "🏪 Business": "🏪 ব্যবসা", "🏭 Industry": "🏭 শিল্প", "🌾 Agriculture": "🌾 কৃষি",
  "Sanctioned load (kW)": "অনুমোদিত লোড (কিলোওয়াট)", "Current balance (Tk)": "বর্তমান ব্যালেন্স (টাকা)",
  "Sanctioned load is printed on your bill. Leave it empty if you don't know.": "অনুমোদিত লোড আপনার বিলে লেখা থাকে। না জানলে খালি রাখুন।",
  "Appliances": "যন্ত্রপাতি", "+ Add an appliance": "+ যন্ত্র যোগ করুন", "Common for {c}": "{c}-এর জন্য সাধারণ", "Others": "অন্যান্য",
  "Something else (type its watts)": "অন্য কিছু (ওয়াট লিখুন)",
  "{n} item": "{n}টি যন্ত্র", "{n} items": "{n}টি যন্ত্র", "Appliance name": "যন্ত্রের নাম", "Remove {x}": "{x} বাদ দিন",
  "kWh/day": "ইউনিট/দিন", "Qty": "সংখ্যা", "Watts": "ওয়াট", "Hours/day": "ঘণ্টা/দিন",
  "Add the appliances on this meter: fans, lights, fridge, AC, pump…": "এই মিটারের যন্ত্রগুলো যোগ করুন: ফ্যান, বাতি, ফ্রিজ, এসি, পাম্প…",
  "Estimated usage": "আনুমানিক ব্যবহার", "{n} kWh/day": "দিনে {n} ইউনিট", "about {n} kWh a month": "মাসে প্রায় {n} ইউনিট",
  "Estimated monthly bill": "আনুমানিক মাসিক বিল",
  "ⓘ {c} rates are placeholders until checked against a real bill.": "ⓘ আসল বিলের সাথে মেলানোর আগ পর্যন্ত {c} রেট অনুমাননির্ভর।",
  "ⓘ BERC residential rates, June 2026, including 5% VAT.": "ⓘ বিইআরসি আবাসিক রেট, জুন ২০২৬, ৫% ভ্যাটসহ।",
  "Save meter →": "মিটার সংরক্ষণ করুন →", "Cancel": "বাতিল", "Delete this meter": "এই মিটার মুছে ফেলুন",
  "Tap again to delete this meter and its history": "মিটার ও এর সব তথ্য মুছতে আবার চাপুন",
  "Give this meter a name, for example Home meter or Shop meter.": "মিটারের একটি নাম দিন, যেমন বাসার মিটার বা দোকানের মিটার।",
  "Add at least one appliance.": "অন্তত একটি যন্ত্র যোগ করুন।", "Every appliance needs a name.": "প্রতিটি যন্ত্রের নাম দিন।",
  "{x}: watts must be between 1 and 100,000.": "{x}: ওয়াট ১ থেকে ১,০০,০০০-এর মধ্যে হতে হবে।",
  "{x}: quantity must be a whole number from 1 to 500.": "{x}: সংখ্যা ১ থেকে ৫০০-এর মধ্যে পূর্ণসংখ্যা হতে হবে।",
  "{x}: hours a day must be between 0 and 24.": "{x}: দিনে ঘণ্টা ০ থেকে ২৪-এর মধ্যে হতে হবে।",
  "Sanctioned load must be 0 or more.": "অনুমোদিত লোড ০ বা তার বেশি হতে হবে।", "Balance must be 0 or more.": "ব্যালেন্স ০ বা তার বেশি হতে হবে।",
  "Could not save. Check your connection and try again.": "সংরক্ষণ করা গেল না। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।",
  "Could not delete the meter.": "মিটার মোছা গেল না।",
  // read my meter
  "A photo of the meter display gives your real use. Your photo is read once and never stored.": "মিটারের ডিসপ্লের একটি ছবি থেকে আপনার আসল ব্যবহার জানা যায়। ছবিটি একবার পড়া হয়, কখনও সংরক্ষণ করা হয় না।",
  "Which meter?": "কোন মিটার?", "Your meter photo": "আপনার মিটারের ছবি",
  "Fill the frame with the meter's display. Avoid glare and hold steady.": "মিটারের ডিসপ্লে যেন পুরো ফ্রেম জুড়ে থাকে। আলোর ঝলক এড়িয়ে ফোন স্থির রাখুন।",
  "📷 Take photo": "📷 ছবি তুলুন", "🖼️ From gallery": "🖼️ গ্যালারি থেকে", "Read the meter →": "মিটার পড়ুন →", "Reading…": "পড়া হচ্ছে…",
  "Type the numbers instead": "বরং সংখ্যাগুলো টাইপ করুন", "Check the reading": "রিডিং মিলিয়ে নিন",
  "kWh register (total units on the meter)": "kWh রেজিস্টার (মিটারের মোট ইউনিট)", "Balance on the meter (Tk)": "মিটারের ব্যালেন্স (টাকা)",
  "Save reading ✓": "রিডিং সংরক্ষণ করুন ✓",
  "Last reading: {k} kWh on {d}.": "শেষ রিডিং: {d} তারিখে {k} ইউনিট।", "This is the first reading for this meter.": "এটি এই মিটারের প্রথম রিডিং।",
  "📷 photo": "📷 ছবি", "✍️ typed": "✍️ টাইপ করা", "{n} kWh": "{n} ইউনিট", "Remove this reading": "এই রিডিং বাদ দিন", "Remove?": "বাদ দেবেন?",
  "Recent readings": "সাম্প্রতিক রিডিং", "No readings yet for {m}.": "{m}-এর কোনো রিডিং এখনও নেই।",
  "Real use from readings: {k} over {d} days.": "রিডিং অনুযায়ী আসল ব্যবহার: {d} দিনে গড়ে {k}।", "{n} kWh a day": "দিনে {n} ইউনিট",
  "A reading is lower than an earlier one, so daily use can't be worked out. Remove the wrong reading with ×. If the meter was replaced, remove the old readings.": "একটি রিডিং আগের রিডিংয়ের চেয়ে কম, তাই দৈনিক ব্যবহার হিসাব করা যাচ্ছে না। × চেপে ভুল রিডিংটি বাদ দিন। মিটার বদলানো হলে পুরোনো রিডিংগুলো বাদ দিন।",
  "Could not remove the reading.": "রিডিং বাদ দেওয়া গেল না।",
  "This phone could not open that image. Use a JPG or PNG (on iPhone: Settings → Camera → Formats → Most Compatible).": "এই ফোনে ছবিটি খোলা গেল না। JPG বা PNG ব্যবহার করুন (আইফোনে: Settings → Camera → Formats → Most Compatible)।",
  "Could not read the photo (HTTP {s}).": "ছবিটি পড়া গেল না (HTTP {s})।",
  "{p}% confident": "{p}% নিশ্চিত", "Please check the digits against your meter. ": "মিটারের সংখ্যার সাথে মিলিয়ে নিন। ",
  "Typed": "টাইপ করা", "Type the numbers shown on your meter's display.": "মিটারের ডিসপ্লেতে যে সংখ্যা দেখা যাচ্ছে তা লিখুন।",
  "Enter the kWh register or the balance.": "kWh রেজিস্টার বা ব্যালেন্স লিখুন।", "Enter the kWh register.": "kWh রেজিস্টার লিখুন।",
  "The kWh reading looks wrong.": "kWh রিডিংটি ভুল মনে হচ্ছে।", "The balance looks wrong.": "ব্যালেন্সটি ভুল মনে হচ্ছে।",
  "This is lower than your last reading ({k} kWh). Check the digits.": "এটি আপনার শেষ রিডিংয়ের ({k} ইউনিট) চেয়ে কম। সংখ্যাগুলো আবার দেখুন।",
  "That would be {n} kWh a day since the last reading. Check the digits.": "তাহলে শেষ রিডিংয়ের পর দিনে {n} ইউনিট হয়। সংখ্যাগুলো আবার দেখুন।",
  " Tap Save again if it is right.": " ঠিক থাকলে আবার সংরক্ষণ চাপুন।",
  "Could not save the reading. Try again.": "রিডিং সংরক্ষণ করা গেল না। আবার চেষ্টা করুন।",
  // solar
  "No inverter we have prices for can run that many panels with this battery. Pick up to {n} panels, or a bigger battery.": "এই ব্যাটারির সাথে এত প্যানেল চালানোর মতো কোনো ইনভার্টারের দাম আমাদের কাছে নেই। সর্বোচ্চ {n}টি প্যানেল বা বড় ব্যাটারি বেছে নিন।",
  "A careful, lower-cost size. Covering everything needs a bigger setup; ask an installer.": "সাবধানী, কম খরচের সাইজ। পুরোটা মেটাতে বড় সিস্টেম লাগবে; একজন ইনস্টলারকে জিজ্ঞেস করুন।",
  "Lead-acid batteries cost less but need replacing about every {y} years.": "লেড-এসিড ব্যাটারির দাম কম, তবে প্রায় প্রতি {y} বছরে বদলাতে হয়।",
  "Your solar system can provide about {k} kWh of energy per day.": "আপনার সোলার সিস্টেম দিনে প্রায় {k} কিলোওয়াট-ঘণ্টা (ইউনিট) বিদ্যুৎ দিতে পারবে।",
  "Inverter, {k} kW": "ইনভার্টার, {k} কিলোওয়াট",
  "Seller prices from {d}. Not a quote.": "বিক্রেতাদের দাম, {d}। এটি কোটেশন নয়।",
  "Custom size": "নিজের মতো সাইজ",
  "{n} panel ({k} kW)": "{n}টি প্যানেল ({k} কিলোওয়াট)",
  "{n} panels ({k} kW)": "{n}টি প্যানেল ({k} কিলোওয়াট)",
  "Stores {k} units (lead-acid)": "{k} ইউনিট জমা রাখে (লেড-এসিড)",
  "Stores {k} units (lithium)": "{k} ইউনিট জমা রাখে (লিথিয়াম)",
  "Lead-acid battery, {k} units": "লেড-এসিড ব্যাটারি, {k} ইউনিট",
  "Lithium battery, {k} units": "লিথিয়াম ব্যাটারি, {k} ইউনিট",
  "My meters": "আমার মিটার",
  "+ Add a meter": "+ মিটার যোগ করুন",
  "Security and data": "নিরাপত্তা ও ডেটা",
  "Set a new password for this account": "এই অ্যাকাউন্টের নতুন পাসওয়ার্ড দিন",
  "Make a new code to reset a forgotten password": "ভুলে যাওয়া পাসওয়ার্ড ফেরাতে নতুন কোড বানান",
  "Remove your account and everything in it": "আপনার অ্যাকাউন্ট ও এর সব তথ্য মুছে ফেলুন",
  "No meters yet.": "এখনো কোনো মিটার নেই।",
  "Close": "বন্ধ করুন",
  "Solar options": "সোলার অপশন",
  "Every system here comes with a battery, so you keep power in the evening and during load-shedding.": "এখানে প্রতিটি সিস্টেমে ব্যাটারি আছে, তাই সন্ধ্যায় ও লোডশেডিংয়ে বিদ্যুৎ থাকে।",
  "Solar prices are not available right now. Try again later.": "সোলারের দাম এখন পাওয়া যাচ্ছে না। পরে আবার চেষ্টা করুন।",
  "This system is built mainly around what you use in daylight. The battery keeps some of it for the evening.": "এই সিস্টেম মূলত দিনের বেলার ব্যবহারের জন্য বানানো। ব্যাটারি কিছুটা সন্ধ্যার জন্য রাখে।",
  "You can add up to {k} kW more panels later on the same inverter.": "একই ইনভার্টারে পরে আরও {k} কিলোওয়াট পর্যন্ত প্যানেল যোগ করতে পারবেন।",
  "A good first step. A bigger system later may need a larger inverter.": "ভালো শুরু। পরে বড় সিস্টেমের জন্য বড় ইনভার্টার লাগতে পারে।",
  "This is a careful, lower-cost size: it covers about {p}% of your units. Covering everything needs a bigger setup; ask an installer to check it.": "এটি সাবধানী, কম খরচের সাইজ: আপনার ইউনিটের প্রায় {p}% মেটায়। পুরোটা মেটাতে বড় সিস্টেম লাগবে; একজন ইনস্টলারকে দিয়ে যাচাই করান।",
  "This battery is lead-acid: cheaper to buy, but it lasts about {y} years before it needs replacing.": "এটি লেড-এসিড ব্যাটারি: কিনতে সস্তা, তবে প্রায় {y} বছর পর বদলাতে হয়।",
  "At today's prices this system does not pay for itself within {y} years. Its main value is backup power.": "আজকের দামে এই সিস্টেমের খরচ {y} বছরে ওঠে না। এর মূল লাভ ব্যাকআপ বিদ্যুৎ।",
  "total cost, installed (estimate)": "মোট খরচ, লাগানোসহ (আনুমানিক)",
  "could save a month": "মাসে বাঁচতে পারে",
  "of your units from solar": "ইউনিট আসবে সোলার থেকে",
  "{h} hrs": "{h} ঘণ্টা",
  "backup for fans and lights": "ফ্যান-লাইটের ব্যাকআপ",
  "☀️ With solar": "☀️ সোলারসহ",
  "What you get": "যা পাবেন",
  "{k} kW in total": "মোট {k} কিলোওয়াট",
  "stores {k} units": "{k} ইউনিট জমা রাখে",
  "Inverter": "ইনভার্টার",
  "runs up to {k} kW": "{k} কিলোওয়াট পর্যন্ত চালায়",
  "Solar panels": "সোলার প্যানেল",
  "Frames, cables and safety switches": "ফ্রেম, তার ও সুরক্ষা সুইচ",
  "Installation": "লাগানোর খরচ",
  "Total": "মোট",
  "Price to be confirmed: the seller could not be checked recently.": "দাম যাচাই বাকি: সম্প্রতি বিক্রেতার কাছে দাম মিলিয়ে দেখা যায়নি।",
  "Money over {y} years": "{y} বছরে টাকার হিসাব",
  "Green line: money saved after paying for the system. Amber dots: a new battery or inverter is bought that year.": "সবুজ রেখা: সিস্টেমের দাম মেটানোর পর জমা টাকা। হলুদ বিন্দু: সেই বছর নতুন ব্যাটারি বা ইনভার্টার কেনা হয়।",
  "Prices from Bangladesh sellers, checked {d}. An estimate, not a quote: ask two installers before you buy.": "বাংলাদেশি বিক্রেতাদের দাম, যাচাই {d}। এটি আনুমানিক, কোটেশন নয়: কেনার আগে দুজন ইনস্টলারকে জিজ্ঞেস করুন।",
  "ⓘ Rough estimate, not your official bill. Rates not yet verified.": "ⓘ মোটামুটি হিসাব, আপনার আসল বিল নয়। রেট এখনো যাচাই হয়নি।",
  "Excludes meter rent.": "মিটার ভাড়া ধরা হয়নি।",
  "Excludes demand charge.": "ডিমান্ড চার্জ ধরা হয়নি।",
  "A photo of the meter display or of your electricity bill. Your photo is read once and never stored.": "মিটারের ডিসপ্লে বা বিদ্যুৎ বিলের ছবি। আপনার ছবি একবার পড়া হয়, কখনো সংরক্ষণ করা হয় না।",
  "📟 Meter display": "📟 মিটারের ডিসপ্লে", "🧾 Electricity bill": "🧾 বিদ্যুৎ বিল",
  "Photograph the whole bill, flat and in good light, so every number is sharp.": "পুরো বিলটি সমান করে ভালো আলোতে ছবি তুলুন, যাতে প্রতিটি সংখ্যা স্পষ্ট থাকে।",
  "Read the bill →": "বিল পড়ুন →", "Check your bill": "আপনার বিল মিলিয়ে দেখুন",
  "less than Tk 1": "১ টাকার কম", "about Tk {n}": "প্রায় {n} টাকা", "Tonight's challenge this month:": "এ মাসে আজ রাতের চ্যালেঞ্জ:", "no units cut yet.": "এখনো কোনো ইউনিট কমেনি।", "{k} kWh used less ({t} off). Your meter readings already count it.": "{k} ইউনিট কম খরচ হয়েছে ({t} কম)। আপনার মিটার রিডিংয়ে এটি আগেই ধরা আছে।", "{k} kWh used less ({t} off), taken off the estimate above.": "{k} ইউনিট কম খরচ হয়েছে ({t} কম), ওপরের হিসাব থেকে বাদ দেওয়া হয়েছে।", "{k} kWh moved after 11 PM: that eases the evening peak but does not lower a home bill, because home rates are the same at every hour.": "{k} ইউনিট রাত ১১টার পরে সরানো হয়েছে: এতে সন্ধ্যার পিকের চাপ কমে, কিন্তু বাসার বিল কমে না, কারণ বাসার রেট সব সময় একই।", "{k} kWh moved after 11 PM, out of the evening peak.": "{k} ইউনিট রাত ১১টার পরে সরানো হয়েছে, সন্ধ্যার পিকের বাইরে।", "Tick what you did. Using less lowers your bill; moving use after 11 PM eases the peak.": "যা করেছেন তাতে টিক দিন। কম ব্যবহার করলে বিল কমে; রাত ১১টার পরে সরালে পিকের চাপ কমে।", "{k} kWh used less ({t} off this month's bill)": "{k} ইউনিট কম খরচ (এ মাসের বিলে {t} কম)", "{k} kWh moved after 11 PM (no change to a home bill)": "{k} ইউনিট রাত ১১টার পরে সরানো (বাসার বিলে পরিবর্তন নেই)", "{k} kWh moved after 11 PM": "{k} ইউনিট রাত ১১টার পরে সরানো", "{k} kWh saved": "{k} ইউনিট সাশ্রয়", "Tonight: {x}.": "আজ রাতে: {x}।", "✓ Saved. Your meter card shows this month's effect.": "✓ সংরক্ষিত। মিটার কার্ডে এ মাসের প্রভাব দেখানো হয়েছে।", "Lead-acid: lower cost, shorter life": "লেড-এসিড: দাম কম, আয়ু কম", "Lithium: costs more, lasts longer": "লিথিয়াম: দাম বেশি, টেকে বেশি",
  "For your home this is the same system as {o}.": "আপনার বাসার জন্য এটি {o}-এর মতো একই সিস্টেম।", " and ": " ও ", "+{k} kWh in {d} days": "{d} দিনে +{k} kWh",
  "This is the first reading for this meter. Read it again in a few days to see how many kWh you used.": "এটি এই মিটারের প্রথম রিডিং। কয়েক দিন পর আবার পড়ুন, তাহলে দেখবেন কত kWh ব্যবহার হয়েছে।",
  "Used since then: {k} kWh in {d} days (about {a} kWh a day).": "তারপর থেকে ব্যবহার: {d} দিনে {k} kWh (দিনে প্রায় {a} kWh)।", "✓ Numbers check out": "✓ সংখ্যাগুলো মিলেছে", "This month's bill (Tk)": "এই মাসের বিল (টাকা)", "Meter rent (Tk)": "মিটার ভাড়া (টাকা)",
  "Some numbers may be misread. Check the ones outlined in red against your bill.": "কিছু সংখ্যা ভুল পড়া হতে পারে। লাল দাগ দেওয়া সংখ্যাগুলো বিলের সাথে মিলিয়ে দেখুন।", "Bill month {m}": "বিলের মাস {m}",
  "Units this month (kWh)": "এই মাসের ইউনিট (kWh)", "Present reading (kWh)": "বর্তমান রিডিং (kWh)", "Reading date": "রিডিংয়ের তারিখ",
  "On the bill": "বিলে", "Bill Bachao": "বিল বাঁচাও", "Energy charge": "এনার্জি চার্জ", "Demand charge": "ডিমান্ড চার্জ", "Meter rent": "মিটার ভাড়া",
  "VAT (5%)": "ভ্যাট (৫%)", "VAT": "ভ্যাট", "This month's bill": "এই মাসের বিল",
  "Bill Bachao's calculation matches this bill to the taka.": "বিল বাঁচাওয়ের হিসাব এই বিলের সাথে টাকায় টাকায় মিলে গেছে।",
  "Bill Bachao's calculation differs from this bill by Tk {n}. Check the numbers read from the photo; if they are right, the bill may include something the app does not know yet.": "বিল বাঁচাওয়ের হিসাব এই বিল থেকে {n} টাকা আলাদা। ছবি থেকে পড়া সংখ্যাগুলো মিলিয়ে দেখুন; ঠিক থাকলে বিলে এমন কিছু আছে যা অ্যাপ এখনো জানে না।",
  "The meter readings on the bill don't match the units. Check them.": "বিলের মিটার রিডিং ইউনিটের সাথে মিলছে না। মিলিয়ে দেখুন।",
  "The bill's lines don't add up to its total. Check the numbers.": "বিলের লাইনগুলো যোগ করলে মোটের সাথে মেলে না। সংখ্যাগুলো মিলিয়ে দেখুন।",
  "Read from your photo; the photo is not stored. Check each number against the bill and correct it if needed.": "আপনার ছবি থেকে পড়া হয়েছে; ছবি সংরক্ষণ করা হয় না। প্রতিটি সংখ্যা বিলের সাথে মিলিয়ে দেখুন, দরকার হলে ঠিক করুন।",
  "Save to {m}": "{m}-এ সংরক্ষণ করুন",
  "Saves the max demand and meter rent to this meter, and the present reading with its date, so your next estimates use them.": "সর্বোচ্চ চাহিদা ও মিটার ভাড়া এই মিটারে, আর বর্তমান রিডিং তারিখসহ সংরক্ষণ হবে, যাতে পরের হিসাবগুলো এগুলো ব্যবহার করে।",
  "Could not save. Try again.": "সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।",
  "Max demand (kW)": "সর্বোচ্চ চাহিদা (কিলোওয়াট)", "Meter rent (Tk a month)": "মিটার ভাড়া (মাসে টাকা)",
  "Both are printed on your bill: \"Max demand (kW)\" and \"Meter rent\". Leave them empty if you don't know, or read your bill to fill them in.": "দুটোই আপনার বিলে লেখা থাকে: \"সর্বোচ্চ চাহিদা (kW)\" ও \"মিটার ভাড়া\"। না জানলে খালি রাখুন, অথবা বিলের ছবি পড়িয়ে পূরণ করুন।",
  "Max demand must be 0 or more.": "সর্বোচ্চ চাহিদা ০ বা তার বেশি হতে হবে।", "Meter rent must be 0 or more.": "মিটার ভাড়া ০ বা তার বেশি হতে হবে।",
  "Excludes demand charge and meter rent.": "ডিমান্ড চার্জ ও মিটার ভাড়া ধরা হয়নি।",
  "ⓘ Estimate, not your official bill. BERC rates from {d}.": "ⓘ আনুমানিক, আপনার আসল বিল নয়। বিইআরসি রেট {d} থেকে।",
  "use the {x} 1 hour less a day to save about Tk {t} a month.": "{x} দিনে ১ ঘণ্টা কম চালালে মাসে প্রায় {t} টাকা বাঁচবে।",
  "Pick an option to see a battery-backed solar system for your home, with its cost and savings.": "একটি অপশন বেছে নিন: ব্যাটারিসহ আপনার বাসার সোলার সিস্টেম, খরচ ও সাশ্রয় দেখুন।",
  "{n} solar panel": "{n}টি সোলার প্যানেল",
  "{n} solar panels": "{n}টি সোলার প্যানেল",
  "Lead-acid battery": "লেড-এসিড ব্যাটারি",
  "Lithium battery": "লিথিয়াম ব্যাটারি",
  "Start small": "ছোট থেকে শুরু",
  "Solar for the whole home, with a battery for the evening.": "পুরো বাসার জন্য সোলার, সন্ধ্যার জন্য ব্যাটারিসহ।",
  "Panels sized for what you use while the sun is up.": "দিনের আলোতে যা ব্যবহার করেন, সেই মাপে প্যানেল।",
  "The lowest starting price. Add panels later.": "সবচেয়ে কম দামে শুরু। পরে প্যানেল যোগ করুন।",
  "Pick a size or a share of your units and see the cost, savings and payback.": "সাইজ বা ইউনিটের অংশ বেছে খরচ, সাশ্রয় ও খরচ ওঠার সময় দেখুন।",
  "Meter": "মিটার", "Add appliances to this meter first.": "আগে এই মিটারে যন্ত্র যোগ করুন।", "Solar assumptions are not loaded.": "সোলারের হিসাবের তথ্য লোড হয়নি।",
  "your meter readings": "আপনার মিটার রিডিং", "your appliance list": "আপনার যন্ত্রের তালিকা",
  "{x} (needs a battery)": "{x} (ব্যাটারি লাগবে)",
  "A {k} kW rooftop system could cover": "{k} কিলোওয়াটের ছাদের সোলার মেটাতে পারে",
  "of {m}'s electricity use": "{m}-এর বিদ্যুৎ ব্যবহারের", "({a} of {b} kWh a month)": "(মাসে {b} ইউনিটের মধ্যে {a})",
  "{k} kW": "{k} কিলোওয়াট", "system size": "সিস্টেমের আকার", "saved a month": "মাসে সাশ্রয়", "{y} yrs": "{y} বছর", "payback": "খরচ উঠবে",
  "installation (est.)": "স্থাপন খরচ (আনুমানিক)", "Grid only": "শুধু গ্রিড", "Monthly bill": "মাসিক বিল", "☀️ Grid + solar": "☀️ গ্রিড + সোলার",
  "Sized to your daytime use ({s}% of your kWh, from when your appliances run). Based on {b}.": "দিনের ব্যবহার অনুযায়ী আকার ঠিক করা ({s}% ইউনিট, যন্ত্র কখন চলে তা থেকে)। ভিত্তি: {b}।",
  "Savings over 10 years": "১০ বছরে সাশ্রয়", "Paid back from year {y}": "{y} বছরে খরচ উঠে যাবে", "Y{n}": "{n}",
  "Total saved after 10 years: Tk {a}, against about Tk {b} to install. At today's tariff; panel wear and price changes are not included.": "১০ বছরে মোট সাশ্রয় ৳{a}, স্থাপন খরচ প্রায় ৳{b}। আজকের ট্যারিফে হিসাব; প্যানেলের ক্ষয় ও দাম বদল ধরা হয়নি।",
  "What solar can take over": "সোলার কোন কোন যন্ত্র চালাতে পারে",
  "Daytime loads match solar output. Evening loads need a battery or the grid.": "দিনের যন্ত্রগুলো সোলারে চলে। সন্ধ্যার যন্ত্রের জন্য ব্যাটারি বা গ্রিড লাগবে।",
  "Today in {p}: about {h} hours of full sun (Open-Meteo). The plan uses the yearly average of {a}.": "আজ {p}-এ প্রায় {h} ঘণ্টা পূর্ণ রোদ (Open-Meteo)। পরিকল্পনায় বছরের গড় {a} ঘণ্টা ধরা হয়েছে।",
  "Battery-backed systems can sell surplus to the grid at Tk 10.50 per unit under the September 2026 scheme. This plan does not count that income.": "সেপ্টেম্বর ২০২৬-এর নিয়মে ব্যাটারিসহ সিস্টেম বাড়তি বিদ্যুৎ প্রতি ইউনিট ৳১০.৫০ দরে গ্রিডে বিক্রি করতে পারে। এই পরিকল্পনায় সেই আয় ধরা হয়নি।",
  "Assumptions": "যে হিসাব ধরা হয়েছে", "Full-sun hours a day": "দিনে পূর্ণ রোদের ঘণ্টা", "System performance": "সিস্টেমের কার্যক্ষমতা",
  "Cost per kW": "প্রতি কিলোওয়াটের খরচ", "Daytime share of use": "দিনের ব্যবহারের অংশ",
  "The cost per kW is not verified for small home systems. Get an installer quote before deciding.": "ছোট বাসার সিস্টেমের প্রতি কিলোওয়াটের খরচ যাচাই করা হয়নি। সিদ্ধান্তের আগে কোনো ইনস্টলারের কাছ থেকে দাম জেনে নিন।",
  "Sources:": "সূত্র:",
  // agent
  "Knows BERC tariffs, your meters and your weather. Ask in English or Bangla.": "বিইআরসির ট্যারিফ, আপনার মিটার আর আবহাওয়া জানে। বাংলা বা ইংরেজিতে জিজ্ঞেস করুন।",
  "Design your system": "আপনার সিস্টেম ডিজাইন করুন", "Cover all my units": "সব ইউনিট কাভার", "Cover my daytime use": "দিনের ব্যবহার কাভার", "Start small (1 kW)": "ছোট থেকে শুরু (১ কিলোওয়াট)", "With a battery": "ব্যাটারি সহ",
  "System size": "সিস্টেমের আকার", "Share of my units covered": "আমার ইউনিটের কত অংশ কাভার", "Battery": "ব্যাটারি", "None": "নেই", "{k} kWh": "{k} ইউনিট (kWh)",
  "Your setup": "আপনার সেটআপ", "How you use the panels": "প্যানেল কীভাবে ব্যবহার করবেন", "Net metering (sell extra units)": "নেট মিটারিং (বাড়তি ইউনিট বিক্রি)", "Self-use only (no export)": "শুধু নিজের ব্যবহার (বিক্রি নেই)",
  "Roof": "ছাদ", "Clear sun all day": "সারাদিন পরিষ্কার রোদ", "Some shade (-10%)": "কিছু ছায়া (-১০%)", "Heavy shade or tilt (-20%)": "বেশি ছায়া বা ঢাল (-২০%)", "Free roof area (m², optional)": "ফাঁকা ছাদের জায়গা (বর্গমিটার, ঐচ্ছিক)", "e.g. 30": "যেমন ৩০",
  "Electricity price rise a year": "বছরে বিদ্যুতের দাম বৃদ্ধি", "None (today's tariff)": "নেই (আজকের ট্যারিফ)",
  "I can install before {d} (Tk 10.50 per exported unit for up to 3 years)": "{d}-এর আগে বসাতে পারব (বাড়তি ইউনিটে ১০.৫০ টাকা, সর্বোচ্চ ৩ বছর)", "The Tk 10.50 scheme needed installation before {d}": "১০.৫০ টাকার স্কিমের জন্য {d}-এর আগে বসাতে হতো",
  "Without a battery this setup tops out at about {p}% of your units; more panels only waste daytime power.": "ব্যাটারি ছাড়া এই সেটআপে সর্বোচ্চ প্রায় {p}% ইউনিট কাভার হয়; বেশি প্যানেল দিলে দিনের বিদ্যুৎ শুধু নষ্ট হয়।",
  "Your roof area limits the size to {k} kW.": "ছাদের জায়গার কারণে সর্বোচ্চ {k} কিলোওয়াট।", "Net Metering Guideline 2025 allows up to your sanctioned load ({k} kW).": "নেট মিটারিং নির্দেশিকা ২০২৫ অনুযায়ী মঞ্জুরকৃত লোড ({k} কিলোওয়াট) পর্যন্ত।",
  "Cumulative cash flow over 25 years": "২৫ বছরের জমা নগদ প্রবাহ",
  "About {p}% of what these panels make is lost because you are not home to use it. A smaller system or a battery pays back sooner.": "এই প্যানেলের প্রায় {p}% বিদ্যুৎ নষ্ট হয়, কারণ তখন আপনি ব্যবহার করেন না। ছোট সিস্টেম বা ব্যাটারি হলে দ্রুত খরচ ওঠে।",
  "With net metering the grid stores your extra units for free, so a battery here is only backup during outages. It lengthens the payback.": "নেট মিটারিংয়ে গ্রিড বিনা খরচে আপনার বাড়তি ইউনিট জমা রাখে, তাই ব্যাটারি শুধু লোডশেডিংয়ের ব্যাকআপ। এতে খরচ উঠতে বেশি সময় লাগে।",
  "This setup does not pay back within {y} years.": "এই সেটআপের খরচ {y} বছরে ওঠে না।", "These panels make {p}% of what you use. Leftover credit is paid at a low rate, so the extra size mainly depends on the export price staying high.": "এই প্যানেল আপনার ব্যবহারের {p}% বিদ্যুৎ বানায়। উদ্বৃত্ত ক্রেডিটের দাম কম, তাই বাড়তি আকারের লাভ রপ্তানি দাম বেশি থাকার ওপর নির্ভর করে।",
  "This size needs about {a} m² of roof, more than the {b} m² you entered.": "এই আকারে প্রায় {a} বর্গমিটার ছাদ লাগে, আপনার দেওয়া {b} বর্গমিটারের বেশি।",
  "A {k} kW system{b} could cover": "{k} কিলোওয়াটের সিস্টেম{b} কাভার করতে পারে", " with a {k} kWh battery": " ও {k} ইউনিটের ব্যাটারি সহ",
  "total cost (est.)": "মোট খরচ (আনুমানিক)", "benefit a month": "মাসে লাভ", "net gain in {y} years": "{y} বছরে নিট লাভ", "yearly return (IRR)": "বার্ষিক রিটার্ন (IRR)", "solar cost per unit": "সোলারের ইউনিট খরচ", "Tk {n}/unit": "{n} টাকা/ইউনিট",
  "Without the Tk 10.50 export income the payback is {y}.": "১০.৫০ টাকার রপ্তানি আয় ছাড়া খরচ ওঠে {y}।", "over {n} years": "{n} বছরের বেশি",
  "Based on {b}: {u} units a month, {s}% used in daylight.": "{b} থেকে: মাসে {u} ইউনিট, {s}% দিনে ব্যবহার।",
  "Cash flow over {y} years": "{y} বছরের নগদ প্রবাহ", "Paid back in year {y}": "{y} বছরে খরচ উঠবে", "Green line: money in hand after the system cost. Amber dots: a new inverter or battery is bought that year.": "সবুজ রেখা: সিস্টেমের খরচ বাদে হাতে থাকা টাকা। হলুদ বিন্দু: ওই বছর নতুন ইনভার্টার বা ব্যাটারি কিনতে হয়।",
  "What it costs": "খরচ কত", "Panels, inverter and installation": "প্যানেল, ইনভার্টার ও স্থাপন", "Panel count and roof space": "প্যানেল সংখ্যা ও ছাদের জায়গা", "{n} x {w} W, {a} m²": "{n} টি x {w} ওয়াট, {a} বর্গমিটার",
  "Later costs: {y} years of upkeep and replacements": "পরের খরচ: {y} বছরের রক্ষণাবেক্ষণ ও বদল",
  "Where the benefit comes from": "লাভ কোথা থেকে আসে", "Electricity you stop buying": "যে বিদ্যুৎ আর কিনতে হয় না", "a month": "প্রতি মাসে", "Extra units paid every 3 months": "প্রতি ৩ মাসে বাড়তি ইউনিটের টাকা", "Panels make in year 1": "প্রথম বছরে প্যানেল বানায়", "{n} kWh": "{n} ইউনিট",
  "Units credited against your bill": "বিলের বিপরীতে জমা ইউনিট", "Left over and paid for": "উদ্বৃত্ত, যার দাম পাবেন", "Used in daylight": "দিনে ব্যবহার", "Moved to evening by the battery": "ব্যাটারি দিয়ে সন্ধ্যায় সরানো", "Lost (not used)": "নষ্ট (ব্যবহার হয়নি)",
  "Less carbon from the grid": "গ্রিডের কার্বন কমে", "{n} t CO₂ a year": "বছরে {n} টন CO₂",
  "Output through the year": "সারা বছরের উৎপাদন", "Bars: what the panels make each month. Line: what you use. The monsoon months (June to September) make the least.": "বার: প্রতি মাসে প্যানেলের উৎপাদন। রেখা: আপনার ব্যবহার। বর্ষার মাসগুলোতে (জুন থেকে সেপ্টেম্বর) উৎপাদন কম।",
  "Fixed cost": "নির্দিষ্ট খরচ", "Battery cost per kWh": "ব্যাটারির প্রতি ইউনিট খরচ", "Panel wear": "প্যানেলের ক্ষয়", "{a}% first year, then {b}% a year": "প্রথম বছর {a}%, তারপর বছরে {b}%", "Export price": "রপ্তানি দাম", "Tk {a} then Tk {b}": "{a} টাকা, পরে {b} টাকা",
  "Costs are market estimates, not installer quotes. Get two quotes before deciding.": "খরচগুলো বাজারের আনুমানিক হিসাব, ইনস্টলারের কোটেশন নয়। সিদ্ধান্তের আগে দুটি কোটেশন নিন।",
  "LiFePO4 lithium": "লিথিয়াম (LiFePO4)", "Tubular lead-acid (IPS)": "টিউবুলার লেড-অ্যাসিড (আইপিএস)", "Tk {n} lakh": "{n} লাখ টাকা", "No battery": "ব্যাটারি নেই",
  "{k} kWh, {c}": "{k} ইউনিট, {c}", "{p}: {u} kWh usable, lasts about {y} years.": "{p}: {u} ইউনিট ব্যবহারযোগ্য, চলে প্রায় {y} বছর।",
  "Cheap to buy, but only half is usable and it wears out fast.": "কিনতে সস্তা, কিন্তু অর্ধেকই ব্যবহার করা যায় এবং দ্রুত নষ্ট হয়।", "Lasts longest and most of it is usable.": "সবচেয়ে বেশি দিন চলে এবং প্রায় পুরোটাই ব্যবহার করা যায়।",
  "Without a battery, on-grid panels switch off in a power cut.": "ব্যাটারি ছাড়া অন-গ্রিড প্যানেল লোডশেডিংয়ে বন্ধ হয়ে যায়।", "Battery: {t}, {k} kWh": "ব্যাটারি: {t}, {k} ইউনিট",
  "Hybrid inverter instead of on-grid (needed for a battery with net metering)": "অন-গ্রিডের বদলে হাইব্রিড ইনভার্টার (নেট মিটারিংয়ে ব্যাটারির জন্য লাগে)",
  "Backup in a power cut": "লোডশেডিংয়ে ব্যাকআপ", "about {h} hours": "প্রায় {h} ঘণ্টা",
  "Backup counts fans, lights, fridge, router and TV ({w} W on average), not the AC or pump.": "ব্যাকআপ হিসাবে ধরা হয়েছে ফ্যান, লাইট, ফ্রিজ, রাউটার ও টিভি (গড়ে {w} ওয়াট), এসি বা পাম্প নয়।",
  "On-grid panels switch off when the grid goes down (a safety rule), so they give no backup in load-shedding. Add a battery for that.": "গ্রিড বন্ধ হলে অন-গ্রিড প্যানেলও বন্ধ হয়ে যায় (নিরাপত্তার নিয়ম), তাই লোডশেডিংয়ে ব্যাকআপ দেয় না। এর জন্য ব্যাটারি যোগ করুন।",
  "{c}/kWh, {u}% usable, {y} yrs": "{c}/ইউনিট, {u}% ব্যবহারযোগ্য, {y} বছর", "Hybrid inverter extra (battery + net metering)": "হাইব্রিড ইনভার্টারের বাড়তি খরচ (ব্যাটারি + নেট মিটারিং)", "{c} per kW": "কিলোওয়াটে {c}",
  "Speak Bangla, English or both": "বাংলা, ইংরেজি বা দুটো মিশিয়ে বলুন", "Your voice is turned into text and not saved.": "আপনার কণ্ঠ লেখায় রূপান্তর হয়, সংরক্ষণ করা হয় না।",
  "Listening… speak in Bangla, English or both": "শুনছি… বাংলা, ইংরেজি বা দুটো মিশিয়ে বলুন", "Understanding your voice…": "আপনার কথা বুঝছি…", "Tap the mic again to speak.": "আবার বলতে মাইকে চাপুন।",
  "Voice input is not switched on yet (no speech key).": "ভয়েস ইনপুট এখনও চালু হয়নি।", "Today's voice limit is reached. Please type your question.": "আজকের ভয়েস সীমা শেষ। প্রশ্নটি লিখে পাঠান।",
  "Could not understand the recording. Please try again.": "রেকর্ডিং বোঝা যায়নি। আবার চেষ্টা করুন।", "The recording is too long. Keep it under 30 seconds.": "রেকর্ডিং অনেক লম্বা। ৩০ সেকেন্ডের মধ্যে বলুন।",
  "e.g. 2": "যেমন ২", "XXXX-XXXX-XXXX": "XXXX-XXXX-XXXX", "Forgot your password?": "পাসওয়ার্ড ভুলে গেছেন?", "Reset your password": "পাসওয়ার্ড নতুন করে দিন",
  "Use the recovery code you saved when you made your account.": "অ্যাকাউন্ট খোলার সময় যে রিকভারি কোড সংরক্ষণ করেছিলেন সেটি দিন।", "Recovery code": "রিকভারি কোড",
  "Set new password →": "নতুন পাসওয়ার্ড দিন →", "Back to log in": "লগ ইনে ফিরে যান", "Save your recovery code": "আপনার রিকভারি কোড সংরক্ষণ করুন",
  "If you forget your password, this code lets you set a new one. Bill Bachao has no email or phone for you, so nobody else can reset it. It is shown only once.": "পাসওয়ার্ড ভুলে গেলে এই কোড দিয়ে নতুন পাসওয়ার্ড দিতে পারবেন। বিল বাঁচাও-এর কাছে আপনার ইমেইল বা ফোন নেই, তাই অন্য কেউ এটি রিসেট করতে পারবে না। কোডটি একবারই দেখানো হয়।",
  "Copy": "কপি", "Copied": "কপি হয়েছে", "Save as a file": "ফাইল হিসেবে রাখুন", "I have saved this code somewhere safe": "কোডটি নিরাপদ জায়গায় রেখেছি", "Continue →": "এগিয়ে যান →",
  "Enter your username and the 12-character code.": "ইউজারনেম ও ১২ অক্ষরের কোডটি দিন।", "Password changed. Please log in.": "পাসওয়ার্ড বদলেছে। লগ ইন করুন।",
  "Username or recovery code is wrong.": "ইউজারনেম বা রিকভারি কোড ভুল।", "Too many tries. Try again tomorrow.": "অনেকবার চেষ্টা হয়েছে। আগামীকাল আবার চেষ্টা করুন।",
  "The code resets your password if you forget it. Making a new one stops the old one from working.": "পাসওয়ার্ড ভুলে গেলে এই কোড দিয়ে রিসেট করা যায়। নতুন কোড বানালে পুরোনোটি আর কাজ করবে না।",
  "Make a new recovery code": "নতুন রিকভারি কোড বানান", "Save this code now. It is shown only once, and your old code no longer works.": "কোডটি এখনই রেখে দিন। এটি একবারই দেখানো হয়, আর পুরোনো কোড আর কাজ করবে না।",
  "Delete my data": "আমার তথ্য মুছে দিন", "Deletes your account, meters, appliances, readings, recharges and challenge history from Bill Bachao. This cannot be undone.": "বিল বাঁচাও থেকে আপনার অ্যাকাউন্ট, মিটার, যন্ত্রপাতি, রিডিং, রিচার্জ ও চ্যালেঞ্জের ইতিহাস মুছে যাবে। এটি আর ফেরানো যাবে না।",
  "Type your username to confirm": "নিশ্চিত করতে আপনার ইউজারনেম লিখুন", "Delete my account and data": "আমার অ্যাকাউন্ট ও তথ্য মুছুন", "Type your username exactly to confirm.": "নিশ্চিত করতে ইউজারনেম হুবহু লিখুন।",
  "Could not delete the account. Try again.": "অ্যাকাউন্ট মোছা যায়নি। আবার চেষ্টা করুন।", "Your account and all its data were deleted.": "আপনার অ্যাকাউন্ট ও এর সব তথ্য মুছে ফেলা হয়েছে।",
  "Could not make a code": "কোড বানানো যায়নি", "Could not set the new password": "নতুন পাসওয়ার্ড দেওয়া যায়নি", "No account": "অ্যাকাউন্ট নেই",
  "Ask about bill or solar": "বিল বা সোলার নিয়ে জিজ্ঞেস করুন", "Your question": "আপনার প্রশ্ন", "Send": "পাঠান",
  "Answers use your own data. Your chat is not saved.": "উত্তর আসে আপনার নিজের তথ্য থেকে। চ্যাট সংরক্ষণ করা হয় না।",
  "Hi {n}! I can check your bill, slab, prepaid balance, solar and tonight's challenge, using your own meters. What would you like to know?": "হ্যালো {n}! আপনার নিজের মিটার থেকে বিল, স্ল্যাব, প্রিপেইড ব্যালেন্স, সোলার আর আজ রাতের চ্যালেঞ্জ দেখে দিতে পারি। কী জানতে চান?",
  "Thinking…": "ভাবছি…",
  "your meters": "আপনার মিটার", "saving ideas": "সাশ্রয়ের উপায়", "bill": "বিল", "what-if": "যদি এমন হয়", "solar plan": "সোলার পরিকল্পনা",
  "weather": "আবহাওয়া", "tonight's challenge": "আজ রাতের চ্যালেঞ্জ", "knowledge base": "জ্ঞানভান্ডার",
  // voice
  "🎙️ Voice": "🎙️ কণ্ঠ", "Speak your question": "প্রশ্নটি বলুন", "Stop listening": "শোনা বন্ধ করুন",
  "Read answers aloud": "উত্তর পড়ে শোনান", "Voice language": "কণ্ঠের ভাষা", "🔊 Listen": "🔊 শুনুন", "⏹ Stop": "⏹ থামান",
  "Listening… speak now": "শুনছি… এখন বলুন",
  "Voice input works in Chrome, Edge and Safari. Type your question here.": "কণ্ঠে প্রশ্ন Chrome, Edge ও Safari-তে কাজ করে। এখানে প্রশ্ন টাইপ করুন।",
  "Microphone access is blocked. Allow it from the lock icon in the address bar.": "মাইক্রোফোন বন্ধ আছে। ঠিকানার পাশের তালা চিহ্ন থেকে অনুমতি দিন।",
  "Didn't hear anything. Tap the mic and speak.": "কিছু শোনা যায়নি। মাইক চেপে কথা বলুন।",
  "Voice input needs the internet.": "কণ্ঠে প্রশ্নের জন্য ইন্টারনেট লাগবে।",
  "This browser can't listen in this language. Try Chrome.": "এই ব্রাউজার এই ভাষায় শুনতে পারে না। Chrome ব্যবহার করে দেখুন।",
  "Voice input stopped. Try again.": "কণ্ঠে প্রশ্ন বন্ধ হয়ে গেছে। আবার চেষ্টা করুন।",
  "This device has no Bangla voice, so Bangla answers may not be read aloud. On Android, install Google Text-to-speech; on Windows, add the Bangla speech pack.": "এই ডিভাইসে বাংলা কণ্ঠ নেই, তাই বাংলা উত্তর পড়ে শোনানো নাও যেতে পারে। অ্যান্ড্রয়েডে Google Text-to-speech, উইন্ডোজে বাংলা স্পিচ প্যাক যোগ করুন।",
  "This browser can't read answers aloud.": "এই ব্রাউজার উত্তর পড়ে শোনাতে পারে না।",
  "The natural voice is not available right now, so the device voice is reading this.": "স্বাভাবিক কণ্ঠ এখন পাওয়া যাচ্ছে না, তাই ডিভাইসের কণ্ঠ পড়ছে।",
  "Voice goes through your browser's speech service.": "কণ্ঠ আপনার ব্রাউজারের স্পিচ সেবার মাধ্যমে কাজ করে।",
  // go solar: loan, export rules, comparison
  "How you pay": "কীভাবে টাকা দেবেন", "Cash": "নগদ", "Solar loan for half the cost": "অর্ধেক খরচ সোলার ঋণে", "Solar loan for 80% of the cost": "৮০% খরচ সোলার ঋণে", "Solar loan for the full cost": "পুরো খরচ সোলার ঋণে",
  "My power company confirmed I get Tk 10.50 without a battery": "বিদ্যুৎ বিতরণ কোম্পানি জানিয়েছে ব্যাটারি ছাড়াও ১০.৫০ টাকা পাব",
  "Government solar loan fund: up to {r}% a year with all fees, {y} years, the first {g} year interest only.": "সরকারি সোলার ঋণ তহবিল: সব ফিসহ বছরে সর্বোচ্চ {r}%, {y} বছর, প্রথম {g} বছর শুধু সুদ।",
  "With net metering the grid stores your extra units, so the battery saves nothing on the bill. Here it gives backup in power cuts and makes the system count as battery-backed for the Tk 10.50 export price.": "নেট মিটারিংয়ে গ্রিড আপনার বাড়তি ইউনিট জমা রাখে, তাই ব্যাটারিতে বিল কমে না। এখানে এটি লোডশেডিংয়ে ব্যাকআপ দেয় এবং ১০.৫০ টাকা দামের জন্য সিস্টেমকে ব্যাটারিসহ হিসেবে গণ্য করায়।",
  "During the loan the instalment ({i}) is more than the monthly benefit ({b}), so you add money each month until it is repaid.": "ঋণের সময় কিস্তি ({i}) মাসিক লাভের ({b}) চেয়ে বেশি, তাই শোধ না হওয়া পর্যন্ত প্রতি মাসে নিজের টাকা যোগ করতে হবে।",
  "Up front": "শুরুতে", "your own money": "নিজের টাকা", "Loan instalment": "ঋণের কিস্তি", "{y} years from year {s}": "{s}য় বছর থেকে {y} বছর",
  "In your pocket each month while repaying: {n}. Loan interest over the whole loan: {t}.": "শোধের সময় প্রতি মাসে হাতে থাকে: {n}। পুরো ঋণে সুদ: {t}।",
  "The Tk 10.50 export price is not counted: news reports tie it to battery-backed systems. Add a battery, or tick the box if your power company says you qualify without one. Leftover units are paid at Tk {r}.": "১০.৫০ টাকার দাম ধরা হয়নি: খবর অনুযায়ী এটি ব্যাটারিসহ সিস্টেমের জন্য। ব্যাটারি যোগ করুন, অথবা বিতরণ কোম্পানি ব্যাটারি ছাড়াই যোগ্য বললে ঘরে টিক দিন। বাড়তি ইউনিটের দাম ধরা হয়েছে {r} টাকা।",
  "Export payouts are counted at {p}%: the distribution company keeps the rest as a maintenance charge.": "রপ্তানির টাকা {p}% ধরা হয়েছে: বাকিটা বিতরণ কোম্পানি রক্ষণাবেক্ষণ চার্জ হিসেবে রাখে।",
  "Day one": "প্রথম দিন থেকে", "your money back": "নিজের টাকা ফেরত",
  "Green line: money in hand after what you paid up front and the loan instalments. Amber dots: a new inverter or battery is bought that year.": "সবুজ রেখা: শুরুতে দেওয়া টাকা ও ঋণের কিস্তি বাদে হাতে থাকা টাকা। কমলা বিন্দু: সে বছর নতুন ইনভার্টার বা ব্যাটারি কেনা হয়।",
  "Net metering, no battery": "নেট মিটারিং, ব্যাটারি ছাড়া", "Net metering + 5.1 kWh battery": "নেট মিটারিং + ৫.১ কিলোওয়াট-ঘণ্টা ব্যাটারি", "Self-use, no battery": "শুধু নিজের ব্যবহার, ব্যাটারি ছাড়া", "Self-use + 5.1 kWh battery": "শুধু নিজের ব্যবহার + ৫.১ কিলোওয়াট-ঘণ্টা ব্যাটারি",
  "Which setup pays best at {k} kW": "{k} কিলোওয়াটে কোন ব্যবস্থায় লাভ বেশি", "Best": "সেরা", "no payback": "খরচ ওঠে না", "cash positive from day one": "প্রথম দিন থেকেই লাভে", "payback {y} yrs": "খরচ ওঠে {y} বছরে",
  "{c}, {p}, {g} in {y} years": "{c}, {p}, {y} বছরে {g}", "Now": "এখন", "Try": "দেখুন",
  "Same panels each time. Best means the most money left after {y} years, with your loan and export choices.": "প্রতিবার একই প্যানেল। সেরা মানে আপনার ঋণ ও রপ্তানির পছন্দসহ {y} বছর পরে সবচেয়ে বেশি টাকা হাতে থাকা।",
  "Share of each export payout you keep": "রপ্তানির টাকার যে অংশ পান", "Tk 10.50 counted": "১০.৫০ টাকা ধরা হয়", "only with a battery (unconfirmed)": "শুধু ব্যাটারিসহ (নিশ্চিত নয়)", "with or without a battery": "ব্যাটারি থাকুক বা না থাকুক",
  "Solar loan": "সোলার ঋণ", "{r}% a year, {y} years, {g} year interest only": "বছরে {r}%, {y} বছর, {g} বছর শুধু সুদ",
  // account
  "Change password": "পাসওয়ার্ড বদলান", "Current password": "বর্তমান পাসওয়ার্ড", "Enter your current password.": "বর্তমান পাসওয়ার্ড লিখুন।", "Current password is wrong.": "বর্তমান পাসওয়ার্ড ভুল।", "Enter your password.": "পাসওয়ার্ড লিখুন।", "Password is wrong.": "পাসওয়ার্ড ভুল।", "New password": "নতুন পাসওয়ার্ড", "Save new password": "নতুন পাসওয়ার্ড সংরক্ষণ করুন",
  "Log out of this device": "এই ডিভাইস থেকে লগ আউট করুন",
  "Use a different password from the current one.": "বর্তমান পাসওয়ার্ড থেকে আলাদা পাসওয়ার্ড দিন।",
  "Could not change the password.": "পাসওয়ার্ড বদলানো গেল না।", "Password changed.": "পাসওয়ার্ড বদলানো হয়েছে।",
};
