import sharp from 'sharp'
import { afterEach, expect, test, vi } from 'vitest'
import { phoneCopy, r2Media } from '../src/media'

afterEach(() => vi.unstubAllGlobals())

test('uploads tell browsers to keep the image a year (keys never change content)', async () => {
  const calls: { url: string; headers: Record<string, string> }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => (calls.push({ url, headers: init.headers as Record<string, string> }), new Response('{}')))
  const png = await sharp({ create: { width: 20, height: 10, channels: 3, background: '#2f6b4f' } }).png().toBuffer()
  const m = r2Media({ accountId: 'acc', token: 't', bucket: 'b', publicBase: 'https://media.example' })
  await m.put('src/a.webp', png)
  await m.putThumb('src/b.webp', png)
  expect(calls.map(c => c.url.split('/objects/')[1])).toEqual(['src/a.webp', 'src/a-480.webp', 'src/b-480.webp'])
  for (const c of calls) expect(c.headers['cache-control']).toBe('public, max-age=31536000, immutable')
})

test('putRaw: the original bytes, unconverted, with their own content type; returns the public URL', async () => {
  const calls: { url: string; headers: Record<string, string>; body: Uint8Array }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => (calls.push({ url, headers: init.headers as Record<string, string>, body: init.body as Uint8Array }), new Response('{}')))
  const jpg = await sharp({ create: { width: 20, height: 10, channels: 3, background: '#2f6b4f' } }).jpeg().toBuffer()
  const m = r2Media({ accountId: 'acc', token: 't', bucket: 'b', publicBase: 'https://media.example' })
  expect(await m.putRaw('facebook/1.jpg', jpg, 'image/jpeg')).toBe('https://media.example/facebook/1.jpg')
  expect(calls).toHaveLength(1)
  expect(calls[0]!.url.split('/objects/')[1]).toBe('facebook/1.jpg')
  expect(calls[0]!.headers['content-type']).toBe('image/jpeg')
  expect(Buffer.from(calls[0]!.body).equals(jpg)).toBe(true)
})

test('ordinary uploads retain their existing unlimited transport when no image-step signal is supplied',async()=>{
 const calls:RequestInit[]=[];vi.stubGlobal('fetch',async(_url:string,init:RequestInit)=>{calls.push(init);return new Response('{}')})
 const bytes=await sharp({create:{width:20,height:10,channels:3,background:'#abcdef'}}).png().toBuffer(),m=r2Media({accountId:'acc',token:'fixture-token',bucket:'b',publicBase:'https://media.example'})
 await m.put('plain.webp',bytes);await m.putLarge('large.webp',bytes,20);await m.putThumb('thumb.webp',bytes);await m.putRaw('raw.png',bytes,'image/png')
 expect(calls).toHaveLength(5);for(const call of calls)expect(call.signal).toBeUndefined()
})

test("a head photo's phone copy: 800 px at most, under its own key, its width told, a repaired photo's note kept in the file", async () => {
  const calls: { url: string; body: Uint8Array; signal: unknown }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => (calls.push({ url, body: init.body as Uint8Array, signal: init.signal }), new Response('{}')))
  const note = '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/></x:xmpmeta>'
  const repaired = (width: number) => sharp({ create: { width, height: 300, channels: 3, background: '#2f6b4f' } }).webp({ lossless: true }).withXmp(note).toBuffer()
  const m = r2Media({ accountId: 'acc', token: 't', bucket: 'b', publicBase: 'https://media.example' })
  for (const [name, width, told] of [['a', 1200, 800], ['b', 640, 640]] as const) {
    const copy = await phoneCopy(await repaired(width))
    expect(copy.width).toBe(told)
    await m.putPhone(`processed/${name}-800.webp`, copy.data)
  }
  expect(calls.map(c => c.url.split('/objects/')[1])).toEqual(['processed/a-800.webp', 'processed/b-800.webp'])
  for (const c of calls) expect(c.signal, 'never waited for without end').toBeInstanceOf(AbortSignal)
  const made = await Promise.all(calls.map(c => sharp(Buffer.from(c.body)).metadata()))
  expect(made.map(x => [x.width, x.height])).toEqual([[800, 200], [640, 300]])
  for (const x of made) expect(x.xmp?.toString()).toContain('adobe:ns:meta/')
})
