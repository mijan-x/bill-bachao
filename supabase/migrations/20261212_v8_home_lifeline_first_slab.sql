-- Correction: on 4 June 2026, one day after the 3 June order, BERC withdrew the increase for the two lowest residential steps.
-- Lifeline (0 to 50 units) stays at Tk 4.63 and the first step (0 to 75 units) stays at Tk 5.26, for all distribution companies,
-- from the June 2026 billing cycle. Every other step and category keeps the 3 June order.
-- Sources: Dhaka Tribune and BSS (4 June 2026), Daily Star, Observer and Daily Sun (4 and 5 June 2026), bdnews24 (5 June 2026).
-- The v6 migration had applied the withdrawn Tk 5.32 and Tk 6.18; this one puts the correct rates back.
update public.tariffs set
  data = '{"vat":0.05,"lifeline":{"max":50,"rate":4.63},"demandRate":42,"slabs":[[75,5.26],[200,8.5],[300,9.1],[400,9.62],[600,15.01],[null,17.35]]}'::jsonb,
  source = 'BERC order of 3 June 2026 (bdnews24, Ittefaq), with the 4 June 2026 revision that keeps lifeline at Tk 4.63 and the first 75 units at Tk 5.26 (Dhaka Tribune, BSS, Daily Star). Demand charge Tk 42 per kW from ebill.info.bd; check on a real bill.'
where category = 'home' and effective_from = '2026-06-01';

-- The knowledge base the coach and agent search must say the same.
update public.rag_chunks set
  chunk_text = replace(replace(chunk_text, 'Tk 5.32', 'Tk 4.63'), 'Tk 6.18', 'Tk 5.26'),
  context_prefix = replace(replace(context_prefix, 'Tk 5.32', 'Tk 4.63'), 'Tk 6.18', 'Tk 5.26')
where chunk_text like '%5.32%' or chunk_text like '%6.18%' or context_prefix like '%5.32%' or context_prefix like '%6.18%';
