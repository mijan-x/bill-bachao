# Bill Bachao — demo script (about 3 minutes)

Live app: https://bill-bachao-navy.vercel.app
Open it on a phone and mirror the screen, or use a laptop with the browser window narrow for the phone parts.

## Before you start
- [ ] Sign up a fresh demo account the evening before (for example `rina_demo`). Add a **Home meter** (home, postpaid) with these appliances, plus a **Shop meter** (business, prepaid) to show categories:
  - Home: Split AC 1.5 ton 3 h, 3 ceiling fans 8 h, refrigerator, 6 LED lights 6 h, LED TV 4 h, washing machine 1 h, water pump 1 h.
  - Shop: 4 tube lights 10 h, 2 ceiling fans 10 h, display fridge, router and POS.
- [ ] Short on time? Tap **Just looking? Open a demo household** on the sign-up screen: it opens a home meter with these appliances and 8 weeks of readings heading past 400 units (no shop meter). Judges can use the same button.
- [ ] Enter two home readings a few days apart (Read my meter → Type the numbers instead) so the dashboard uses measured use and shows the slab warning. Add a shop recharge and a balance reading.
- [ ] Have a clear photo of a real meter display on the phone for the live reading.
- [ ] Open the agent once and ask one question, so the first answer in front of the judges is not the slowest.
- [ ] On the demo device: allow the microphone for the site once, and check that a Bangla voice is installed (the agent shows a note if not).
- [ ] Backup: a screen recording of this whole script, and the screenshots in `docs/screenshots/`.

## The script
| Time | Screen | Say | Do |
|---|---|---|---|
| 0:00 | Sign-up page | "In Bangladesh the bill jumps when you cross a slab: above 200 units every unit costs more. Most families find out when the bill arrives. Bill Bachao warns them before." | Point at the sign-up form. |
| 0:15 | Sign-up | "No phone number, no email: a name, an area and a password. Data stays private." | Show the fields; switch to the prepared account (log in). |
| 0:25 | Dashboard | "This home will pay about Tk 2,600 this month. At this pace it crosses the 200-unit slab in under two weeks, and we say exactly how much less to use each day to stay under." | Point at the bill, the slab bar and the warning. |
| 0:45 | Dashboard | "The numbers come from the meter readings, not guesses. The appliance list explains where the electricity goes, and the easiest saving is one hour less AC a day: about Tk 330 a month." | Point at the donut chart and the Easiest saving box. |
| 1:00 | Read my meter | "Reading the meter is one photo. AI reads the digits; the photo is never stored." | Take or pick the meter photo → Read the meter → show the reading → Save. |
| 1:25 | Dashboard, lower part | "Weather for your own upazila turns into tips. On a cool day the AC can rest; in dangerous heat we never tell anyone to cut cooling." | Scroll to the weather card. |
| 1:40 | Tonight's challenge | "From 7 to 11 PM the whole grid peaks. Tonight's challenge is built from this home's own appliances: run the pump after 11, lights off in empty rooms." | Tick two actions → Join tonight. Point out that the goal counts units used less, and that the meter card's kWh a month, daily estimate and taka follow. |
| 2:00 | Go solar | "Would rooftop solar pay off? Drag the size or the share of units covered, add a battery or a solar loan, and the cost, monthly benefit and payback update. The app compares four setups of the same panels and marks the one that pays best. The Tk 10.50 export price only counts for battery-backed systems, and we flag that costs are estimates." | Open Go solar; drag the size slider, then tap Try on another setup in the comparison, then pick a solar loan. |
| 2:20 | Energy agent | "And you can just ask, in Bangla, even by voice." | Switch the app to বাংলা (top right), tap 🎤 and ask "আমার বিল কীভাবে কমাবো?". The answer is read aloud. |
| 2:40 | Energy agent | "Every number here came from the same tested engine, not from the AI's imagination. If the AI tries to add things up itself, the engine gives it the exact figure instead." | Point at the tool chips above the answer. |
| 2:50 | Close | "Bill Bachao: see the bill coming, cut it, and move use out of the evening peak. Built by Team JU_Segfault." | |

## If something goes wrong
| Problem | What to do |
|---|---|
| The meter photo is not read | Tap "Type the numbers instead" and say: "If the photo is unclear, typing works too." |
| The agent is slow or says it could not answer | Ask again once (it falls back to a second model). If it still fails, switch to the backup recording for that part. |
| No internet | Use the screen recording and screenshots. |

## Likely questions
- **Where do the tariffs come from?** Home, business and agriculture: the BERC order of 1 June 2026. Industry is still a placeholder and the app says so.
- **Is the AI making up numbers?** No. The agent can only answer with figures returned by tools that run our tested engine (64 automated tests).
- **What about privacy?** No meter number, phone or email; photos are read once and not stored; every table has row-level security.
- **What does it cost to run?** Free tiers: Supabase, Vercel and Cerebras (one model, Qwen 3.8 27B, for chat, meter photos and the coach), with daily limits per user. Gemini is only a backup.
