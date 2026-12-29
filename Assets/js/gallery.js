const art = [['Sand Skull', 2020], ['Modern House 3D', 2021], ['APC Orthographic', 2021], ['McLaren 720s 3D', 2021], ['The Escape', 2021], ['Outcast', 2021], ['Imaginative Forest', 2021], ['Hope Stream', 2021], ['Pine Tree Platform', 2021], ['Heroic', 2022], ['Black Fox', 2022], ['Room Orthographic', 2022], ['NFT Minotaur', 2022], ['Motologo', 2022], ['NFT Zombie', 2022]];
const box = document.getElementById('viewer');
document.getElementById('art').innerHTML = art.map(([t, y], i) =>
  `<button type="button" data-i="${i}"><img src="Assets/img/web/gal${i + 1}.jpg" alt="" width="1300" height="860"${i > 5 ? ' loading="lazy"' : ''}><b>${t}</b>, ${y}</button>`).join('');
document.getElementById('art').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const [t, y] = art[b.dataset.i];
  box.querySelector('img').src = `Assets/img/web/gal${+b.dataset.i + 1}.jpg`;
  box.querySelector('img').alt = t;
  box.querySelector('span').textContent = `${t}, ${y}`;
  box.showModal();
});
box.addEventListener('click', e => { if (e.target === box) box.close(); });
