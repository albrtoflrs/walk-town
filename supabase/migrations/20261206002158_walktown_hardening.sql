revoke execute on function public.my_burgo_id() from authenticated;
comment on table public.visits is 'Sin políticas a propósito: solo se accede con las funciones send_visit, collect_visit, claim_market_fees y recent_visitors, que comprueban auth.uid().';
