/**
 * For tests. The ten made-up entries in section 8 of decision 0001, by their IDs and letter for letter. They stay
 * as they are for good, because real entries have the same form.
 */
export const TEN = {
  phone: {
    id: '4c43fd13ceae797efd6400bd1589401a',
    text: '{"body":{"device":"5ec9cacd2fc9339b389fc943ee386fb7","key":"15b94c7f44926bf54336f52408febbe3f7accfe0ad15643d4c665a7c0ae9a295","name":"Blue phone","number":1,"role":"owner","version":1},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"device","written":{"at":1799582400000,"clock":1799582400000,"number":1,"offset":480,"tick":0,"zone":"Asia/Manila"}}',
  },
  peso: {
    id: '7510d3bac51d50ee25b66e6fcb73f85a',
    text: '{"body":{"code":"PHP","decimals":2,"symbol":"₱"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"currency","written":{"at":1799582400000,"clock":1799582400000,"number":2,"offset":480,"tick":1,"zone":"Asia/Manila"}}',
  },
  cash: {
    id: '1b2055ad486d6ce4fab12e521a11e950',
    text: '{"body":{"balance":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":325000},"name":"Cash","type":"hand"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"account","written":{"at":1799582520000,"clock":1799582520000,"number":3,"offset":480,"tick":0,"zone":"Asia/Manila"}}',
  },
  wallet: {
    id: 'c39f6b4d5d290908e42755f9ba4902f7',
    text: '{"body":{"balance":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":418000},"name":"E-wallet","type":"debit"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"account","written":{"at":1799582580000,"clock":1799582580000,"number":4,"offset":480,"tick":0,"zone":"Asia/Manila"}}',
  },
  cakes: {
    id: '3360647cc5470751dad5f403cca5d617',
    text: '{"body":{"colour":"orange","for":"spending","icon":{"emoji":"🍰"},"name":"Cakes"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"categories/category","written":{"at":1799582640000,"clock":1799582640000,"number":5,"offset":480,"tick":0,"zone":"Asia/Manila"}}',
  },
  snack: {
    id: 'cb12813d0b9986132466692f5876be97',
    text: String.raw`{"body":{"account":"1b2055ad486d6ce4fab12e521a11e950","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":26500},"category":"3360647cc5470751dad5f403cca5d617","day":"2027-01-11","name":"Piñata \"Café\"","note":"Two slices\nfor the team"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"expense","written":{"at":1799642100000,"clock":1799642100000,"number":6,"offset":480,"tick":0,"zone":"Asia/Manila"}}`,
  },
  move: {
    id: 'dd054187c74b3441cd21e4aee1a2a2b6',
    text: '{"body":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":100000},"day":"2027-01-11","fee":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":1500}},"from":"c39f6b4d5d290908e42755f9ba4902f7","to":"1b2055ad486d6ce4fab12e521a11e950"},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"transfer","written":{"at":1799646600000,"clock":1799646600000,"number":7,"offset":480,"tick":0,"zone":"Asia/Manila"}}',
  },
  count: {
    id: '66899f4bb763c48c855da92b4e2e847c',
    text: '{"body":{"account":"1b2055ad486d6ce4fab12e521a11e950","amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":390000},"before":"1b2055ad486d6ce4fab12e521a11e950","gap":"everyday","knew":["cb12813d0b9986132466692f5876be97","dd054187c74b3441cd21e4aee1a2a2b6"]},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"count","written":{"at":1799658000000,"clock":1799658000000,"number":8,"offset":480,"tick":0,"zone":"Asia/Manila"}}',
  },
  fixed: {
    id: 'c231d90cf3c6a06430e2825e00156e67',
    text: '{"body":{"of":"cb12813d0b9986132466692f5876be97","set":{"amount":{"currency":"7510d3bac51d50ee25b66e6fcb73f85a","minor":25600}},"was":{"amount":"cb12813d0b9986132466692f5876be97"}},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"correct","written":{"at":1799658000000,"clock":1799657940000,"number":9,"offset":480,"tick":1,"zone":"Asia/Manila"}}',
  },
  gone: {
    id: '8b146bbf1d0e3833f8a865b1fc6d42f6',
    text: '{"body":{"fixes":["c231d90cf3c6a06430e2825e00156e67"],"of":"cb12813d0b9986132466692f5876be97","saw":["cb12813d0b9986132466692f5876be97"]},"by":"5ec9cacd2fc9339b389fc943ee386fb7","form":1,"kind":"remove","written":{"at":1799658300000,"clock":1799658300000,"number":10,"offset":480,"tick":0,"zone":"Asia/Manila"}}',
  },
} as const
