/* This file runs inside WeChat's open data domain. Friend records stay here. */
const canvas = wx.getSharedCanvas();
const ctx = canvas.getContext('2d');

function render(rows, key, error) {
  const width = canvas.width || 666;
  const height = canvas.height || 870;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = '#FFF6EE';
  ctx.fillRect(0, 0, width, height);
  const padded = width * 0.045;
  ctx.fillStyle = '#1F3A5F';
  ctx.font = `${Math.round(width * 0.045)}px sans-serif`;
  if (error || !rows.length) {
    ctx.fillText(error ? 'Friend rankings unavailable' : 'No friend results yet', padded, 50);
    return;
  }
  rows.slice(0, 10).forEach((record, index) => {
    const y = 56 + index * Math.min(72, Math.floor((height - 48) / 10));
    const values = Object.fromEntries(record.KVDataList.map(({ key, value }) => [key, value]));
    ctx.fillStyle = index % 2 ? '#FFF6EE' : '#FFE9DE';
    ctx.fillRect(0, y - 38, width, Math.min(62, Math.floor((height - 48) / 10)));
    ctx.fillStyle = '#1F3A5F';
    ctx.textAlign = 'left';
    const nickname = (record.nickname || '').replace(/\p{Script=Han}+/gu, '').trim().slice(0, 12);
    ctx.fillText(`${index + 1}.  ${nickname || 'Friend'}`, padded, y, width * 0.6);
    ctx.textAlign = 'right';
    ctx.fillText(`${values.eqgHighest || 'A1'}  ·  ${values[key] || 0}`, width - padded, y);
    ctx.textAlign = 'left';
  });
}

wx.onMessage((event) => {
  if (event.type !== 'eqg-ranking') return;
  const key = event.variants ? 'eqgVariants' : 'eqgStars';
  wx.getFriendCloudStorage({
    keyList: [key, 'eqgHighest'],
    success: ({ data }) => {
      const score = (record) => Number(record.KVDataList.find((item) => item.key === key)?.value ?? 0);
      render(data.sort((a, b) => score(b) - score(a)), key, false);
    },
    fail: () => render([], key, true),
  });
});
