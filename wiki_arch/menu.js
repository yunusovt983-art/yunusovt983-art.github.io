/* The menus of the top bar ("DataBase", "AI"): <details> dropdowns. Opening one closes the
   others; an outside click closes all of them, and Escape closes the open one. */
{
  const menus = [...document.querySelectorAll('details.dbm')];
  menus.forEach(menu => menu.addEventListener('toggle', () => {
    if (menu.open) menus.forEach(other => { if (other !== menu) other.open = false; });
  }));
  document.addEventListener('click', e => {
    menus.forEach(menu => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
  });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape') return;
    const menu = menus.find(m => m.open);
    if (menu) { menu.open = false; menu.querySelector('summary').focus(); }
  });
}
