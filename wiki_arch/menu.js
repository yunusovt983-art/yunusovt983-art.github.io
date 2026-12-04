/* The "DataBase" menu of the top bar: a <details> dropdown that closes on an outside click and on Escape. */
{
  const menu = document.getElementById('dbm');
  if (menu) {
    document.addEventListener('click', e => { if (menu.open && !menu.contains(e.target)) menu.open = false; });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && menu.open) { menu.open = false; menu.querySelector('summary').focus(); }
    });
  }
}
