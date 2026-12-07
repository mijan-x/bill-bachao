-- Record sources for the solar assumptions (applied live). Cost per kW stays unverified for small home systems.
update public.solar_assumptions
set source = 'Sun: about 4.5 kWh/m2 a day (Future Startup, 29 Oct 2026; Springer, Mondal and Islam 4.5 to 4.8). Cost: Tk 70,000 per kW is an UNVERIFIED small-system estimate; large rooftop plants cost Tk 40,000 to 45,000 per kW (Prothom Alo: Tk 40 to 45 million per MW). Surplus from battery-backed systems is bought at Tk 10.50 per unit (bdnews24, Sep 2026); not counted here.'
where region = 'BD-default';
