/* Simulates the yield/override state machine without a browser. */
function scenario(name, sidebarExpanded, forced, expectedHidden){
  const shouldYield = sidebarExpanded && !forced;
  const pass = shouldYield === expectedHidden;
  console.log((pass?'PASS':'FAIL'), name, '→ hidden:', shouldYield);
  return pass;
}
let ok = true;
ok &= scenario('sidebar closed, normal',            false, false, false);
ok &= scenario('sidebar open, yields',              true,  false, true);
ok &= scenario('sidebar open, user pulled up',      true,  true,  false);
ok &= scenario('sidebar closed, user pulled up',    false, true,  false);
ok &= scenario('user released override',            true,  false, true);
console.log(ok ? '\nstate machine ok' : '\nFAILURES');
process.exit(ok?0:1);
