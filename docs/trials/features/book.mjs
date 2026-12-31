// one made-up life. Days are plain numbers, amounts are whole numbers of the smallest unit
export const book = () => {
  let n = 0; const J = [], put = (kind, body, x) => { const e = { id: 'e' + ++n, at: n, kind, body, ...x }; J.push(e); return e.id; }, C = { counts: true }, spend = (day, account, name, amount, x) => put('entry', { day, account, name, amount, ...x });
  const php = put('money', { code: 'PHP', symbol: '₱', decimals: 2, main: true }), usd = put('money', { code: 'USD', symbol: 'US$', decimals: 2 });
  put('account', { id: 'pay', name: 'Payroll', start: 9000000, keep: 1500000, cur: php }); put('account', { id: 'cash', name: 'Cash', start: 300000, cur: php }); put('account', { id: 'usd', name: 'Savings', start: 500000, cur: usd }); put('account', { id: 'card', name: 'Card', start: -1300000, cur: php }); put('cards/terms', { account: 'card', cut: 2 }, C);
  put('categories/made', { id: 'food' }, C);
  spend(80, 'cash', 'Market', -145000, { category: 'food' }); const lunch = spend(98, 'card', 'Lunch', -24000, { category: 'food' }); spend(99, 'pay', 'To Cash', -200000, { to: 'cash' });
  const water = put('item', { name: 'Water', amount: -64000, varies: true, first: 11, every: 30, account: 'pay' }), pay = put('item', { name: 'Pay', amount: 3700000, first: 70, every: 30, account: 'pay' }), gym = put('item', { name: 'Gym', amount: -150000, first: 95, every: 7, account: 'card' }); put('starts', { item: pay }); put('income/pay', { item: pay });
  const all = (what, no) => ({ settles: [{ what, no }] }); put('period', { day: 40 }); const p0 = spend(70, 'pay', 'Pay', 3700000, all(pay, 0)); put('period', { by: p0 }); [68150, 65510, 70000].forEach((m, k) => spend(11 + k * 30, 'pay', 'Water', -m, all(water, k))); const p1 = spend(100, 'pay', 'Pay', 3700000, all(pay, 1)); put('period', { by: p1 });
  const washer = put('item', { name: 'Washer', amount: -185000, first: 10, every: 30, times: 12, account: 'card', aside: 'now' }), sofa = put('item', { name: 'Sofa', amount: -90000, first: 60, every: 30, times: 6, account: 'card' }); put('installments/bought', { item: washer }); put('installments/bought', { item: sofa });
  for (let k = 0; k < 3; k++) spend(10 + k * 30, 'card', 'Washer', -185000, all(washer, k)); spend(60, 'card', 'Sofa', -90000, all(sofa, 0));
  const loan = put('item', { name: 'Car loan', amount: -900000, first: 85, every: 30, times: 24, account: 'pay' }); put('loans/taken', { item: loan }); spend(85, 'pay', 'Car loan', -900000, all(loan, 0));
  const figure = put('item', { name: 'Figure', amount: -890000, first: 160, account: 'pay', aside: 'now' }); put('preorders/ordered', { item: figure }); put('budgets/set', { category: 'food', amount: 900000, cur: php }, C); put('tags/put', { on: lunch, tag: 'work' }); put('exclude/on', { what: 'usd' }, C); put('item', { name: 'Trip', amount: -2400000, first: 150, account: 'pay' });
  return { J, put, spend, C, all, ids: { p1, php, usd, lunch, water, pay, gym, washer, sofa, figure, loan } };
};
