import axios from 'axios';

async function main() {
  const base = process.env.API || 'http://localhost:8080';
  const text = process.argv.slice(2).join(' ') || 'I want two idli and one dosa';
  try {
    const res = await axios.post(`${base}/test/simulate`, { text });
    console.log('simulate.ok', Boolean(res.data?.success));
    console.log('intent', res.data?.llmResult?.intent);
    console.log('ttsUrl', res.data?.ttsResult?.audioUrl);
  } catch (e) {
    console.error('simulate.err', e.response?.status, e.response?.data || e.message);
    process.exit(1);
  }
}

main();
