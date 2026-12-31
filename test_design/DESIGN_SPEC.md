# ShopPulse POS — Design & Offline-First PWA Architecture

## 1. Penpot Import Guide (Penpot ထဲသို့ ထည့်သွင်းနည်း)
Penpot သည် `.svg` ဖိုင်များကို editable vector layers (Frames, Rectangles, Text, Groups) အဖြစ် တိုက်ရိုက် Import လုပ်နိုင်ပါသည်။
1. [design.penpot.app](https://design.penpot.app) တွင် Project အသစ်တစ်ခု ဖွင့်ပါ။
2. `penpot-artboards/` ဖိုလ်ဒါထဲမှ SVG ဖိုင် ၅ ခုကို Penpot Canvas ထဲသို့ Drag & Drop ဆွဲထည့်ပါ-
   - `01-pos-checkout.svg` — အရောင်းကောင်တာ (POS Checkout)
   - `02-inventory-products.svg` — ကုန်ပစ္စည်းနှင့် စတော့ (Inventory & Stock)
   - `03-ai-marketing-studio.svg` — AI Marketing Studio & Sales Analysis
   - `04-marketing-news-tips.svg` — နေ့စဉ်/အပတ်စဉ် Digital Marketing News & Tips
   - `05-settings-sync-api.svg` — Google Account Auto-Backup & BYOK AI API Key

---

## 2. Core Features & UX Flow

### A. Cross-OS Browser App (Offline-First PWA)
- **Technology:** Progressive Web App (PWA) — Windows, macOS, Linux, Android, iOS အားလုံး၏ Browser (Chrome, Edge, Safari) တွင် Install လုပ်ပြီး App တစ်ခုလို သုံးနိုင်သည်။
- **Local Database:** Browser ထဲရှိ **IndexedDB** (ဥပမာ `Dexie.js`) ကို အသုံးပြုထားသဖြင့် အင်တာနက်မရှိချိန်တွင်လည်း အရောင်းဖွင့်ခြင်း၊ ဘောင်ချာထုတ်ခြင်း၊ Stock စစ်ခြင်းများကို အပြည့်အဝ လုပ်ဆောင်နိုင်သည်။
- **Service Worker:** App UI နှင့် Static Assets များကို Cache လုပ်ထားပေးသည်။

### B. Online Google Drive Auto-Backup
- **OAuth 2.0 Scope:** `https://www.googleapis.com/auth/drive.appdata` (သို့မဟုတ် သီးသန့် `ShopPulse_Backups` folder) ကိုသုံးပြီး User ၏ Google Drive ထဲသို့ Encrypted JSON/SQLite snapshot အဖြစ် သိမ်းဆည်းသည်။
- **Auto-Sync Trigger:** Browser တွင် `window.addEventListener('online', ...)` ဖြင့် အင်တာနက်ပြန်ချိတ်မိသည်နှင့် Pending ဖြစ်နေသော အရောင်းဒေတာများကို Google Drive သို့ အလိုအလျောက် Upload လုပ်ပေးသည်။

### C. BYOK AI Marketing Studio (Online Only)
- **Bring Your Own Key (BYOK):** ဆိုင်ရှင်၏ ကိုယ်ပိုင် Gemini / OpenAI / Claude API Key ကို Browser Local Storage / IndexedDB တွင်သာ သိမ်းဆည်းသည်။
- **Sales-to-Prompt Pipeline:**
  1. Local IndexedDB မှ လွန်ခဲ့သော ရက် ၃၀ စာ Top-selling items, Slow-moving stock, Peak hours များကို Browser ထဲမှာပင် Summary တွက်ချက်သည်။
  2. Online ဖြစ်နေချိန်တွင် ထို Summary ကိုသာ User ၏ AI API ထံ ပို့ပြီး 7-Day Content Plan, Facebook/TikTok/Telegram Post Ideas နှင့် Caption များ ထုတ်ပေးသည်။
  3. ထွက်လာသော Plan ကို "Save Offline" နှိပ်ပြီး အင်တာနက်ပိတ်ချိန်တွင် ပြန်ကြည့်နိုင်သည်။

### D. Daily / Weekly Digital Marketing News, Tips & Tricks
- ဆိုင်ရှင်များအတွက် နေ့စဉ် (Daily) သို့မဟုတ် အပတ်စဉ် (Weekly) Marketing News & Tips များကို Lightweight JSON Feed မှတစ်ဆင့် Online ဖြစ်ချိန်တွင် Sync ဆွဲယူပြီး Offline ဖတ်ရှုနိုင်ရန် Cache လုပ်ပေးထားသည်။
