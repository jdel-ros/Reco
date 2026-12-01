<script setup>
import { ref, computed, onMounted, onUnmounted, watch, nextTick } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { supabase } from '@/lib/supabase'
import { getPalette, tones as makeTones } from '@/lib/palette'

const route = useRoute()
const router = useRouter()
const PER = 3 
const bg = ref({ a: '#141210', b: '#141210' })
const recos = ref([])
const progress = ref(0)
const active = ref(null)
const menuOpen = ref(false)
const shuffling = ref(false)
const rollCover = ref(null)
const search = ref('')
const isMobile = ref(false)
const genres = ref([])
const genreLinks = ref([])
const selectedGenres = ref([])
const filterOpen = ref(false)

let linkReady = false
let mq
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const idx = computed(() => Math.min(Math.floor(progress.value), Math.max(recos.value.length - 1, 0)))

let bgTimer
let ticking = false

onMounted(async () => {
	const { data } = await supabase
		.from('recommendations')
		.select('*')
		.order('published_at', { ascending: false })
	recos.value = data ?? []
	recos.value.forEach((r) => { if (r.cover_url) new Image().src = r.cover_url })

	window.addEventListener('scroll', onScroll, { passive: true })
	window.addEventListener('keydown', onKey)
	window.addEventListener('wheel', cancelAnim, { passive: true })
	window.addEventListener('touchstart', cancelAnimTouch, { passive: true })
	window.addEventListener('touchmove', cancelAnim, { passive: true })
	const i = recos.value.findIndex((r) => r.id === route.query.reco)
	await nextTick()
	if (i > 0) window.scrollTo({ top: i * window.innerHeight * PER, behavior: 'instant' })
	onScroll()
	mq = window.matchMedia('(max-width: 640px)')
	isMobile.value = mq.matches
	mq.addEventListener('change', updateMobile)
	linkReady = true
	const [g, gl] = await Promise.all([
		supabase.from('genres').select('*'),
		supabase.from('recommendation_genres').select('recommendation_id, genre_id'),
	])
	genres.value = (g.data ?? []).sort((a, b) => a.name.localeCompare(b.name, 'fr'))
	genreLinks.value = gl.data ?? []
})

let urlTimer
watch(idx, () => {
	if (!linkReady || !current.value) return
	clearTimeout(urlTimer)
	urlTimer = setTimeout(() => router.replace({ query: { reco: current.value.id } }), 400)
})

function updateMobile(e) {
	isMobile.value = e.matches
}

const copied = ref(false)

async function copyLink() {
	const url = `${location.origin}${route.path}?reco=${current.value.id}`
	await navigator.clipboard.writeText(url)
	copied.value = true
	setTimeout(() => (copied.value = false), 1500)
}

onUnmounted(() => {
	window.removeEventListener('scroll', onScroll)
	window.removeEventListener('keydown', onKey)
	window.removeEventListener('wheel', cancelAnim)
	window.removeEventListener('touchstart', cancelAnimTouch)
	window.removeEventListener('touchmove', cancelAnim)	
	mq?.removeEventListener('change', updateMobile)
	clearTimeout(bgTimer)
	clearTimeout(urlTimer)
})

async function randomReco() {
	if (shuffling.value || recos.value.length < 2) return
	let i
	do {
		i = Math.floor(Math.random() * recos.value.length)
	} while (i === idx.value)

	window.scrollTo({ top: i * window.innerHeight * PER, behavior: 'instant' })
	shuffling.value = true

	let delay = 60
	while (delay < 320) {
		rollCover.value = recos.value[Math.floor(Math.random() * recos.value.length)]
		await sleep(delay)
		delay *= 1.25
	}
	rollCover.value = recos.value[i]
	await sleep(250)
	shuffling.value = false
}

function onScroll() {
	if (ticking) return
	ticking = true
	requestAnimationFrame(() => {
		progress.value = Math.max(0, window.scrollY / (window.innerHeight * PER))
		ticking = false
	})
}

const busy = ref(false)
let cancelled = false
let lastUser = 0
const cancelAnim = () => {
	cancelled = true
	lastUser = performance.now()
}
const cancelAnimTouch = () => {
	cancelled = true
}
function animateScroll(from, to, duration) {
	return new Promise((resolve) => {
		const start = performance.now()
		const step = (now) => {
			if (cancelled) return resolve()
			const k = Math.min((now - start) / duration, 1)
			window.scrollTo({ top: from + (to - from) * k, behavior: 'instant' })
			k < 1 ? requestAnimationFrame(step) : resolve()
		}
		requestAnimationFrame(step)
	})
}

async function nextReco() {
	if (busy.value || shuffling.value || idx.value >= recos.value.length - 1) return
	busy.value = true
	cancelled = false

	const H = window.innerHeight * PER
	const i = idx.value
	const p = t.value >= 0.35 && t.value < 0.65 ? i + 0.65 : progress.value

	await animateScroll(p * H, (i + 1) * H, Math.max(600, 2400 * (i + 1 - p)))
	if (!cancelled) await sleep(100)
	if (!cancelled) await animateScroll((i + 1) * H, (i + 1.4) * H, 900)

	busy.value = false
}

function goTo(i) {
	window.scrollTo({ top: i * window.innerHeight * PER, behavior: 'instant' })
	menuOpen.value = false
	search.value = ''
}

function onKey(e) {
	if (menuOpen.value || shuffling.value) return
	if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return
	if (e.key === 'ArrowRight' && idx.value < recos.value.length - 1) goTo(idx.value + 1)
	if (e.key === 'ArrowLeft' && idx.value > 0) goTo(idx.value - 1)
	if (menuOpen.value || shuffling.value || busy.value) return
}


const usedGenres = computed(() => {
	const used = new Set(genreLinks.value.map((l) => l.genre_id))
	return genres.value.filter((g) => used.has(g.id))
})

const recoIdsInSelection = computed(() => {
	const ids = new Set(selectedGenres.value)
	return new Set(genreLinks.value.filter((l) => ids.has(l.genre_id)).map((l) => l.recommendation_id))
})

const filtered = computed(() => {
	const q = norm(search.value.trim())
	const byGenre = selectedGenres.value.length > 0
	return recos.value
		.map((r, i) => ({ ...r, i }))
		.filter((r) => (!byGenre || recoIdsInSelection.value.has(r.id))
			&& (!q || norm(r.title).includes(q) || norm(r.artist).includes(q)))
})

function toggleGenre(id) {
	selectedGenres.value = selectedGenres.value.includes(id)
		? selectedGenres.value.filter((g) => g !== id)
		: [...selectedGenres.value, id]
}

const ease = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2)

const t = computed(() => progress.value - idx.value)

const flip = computed(() => {
	const x = t.value
	if (x < 0.35) return ease(x / 0.35) * 180
	if (x < 0.65) return 180
	return 180 + ease((x - 0.65) / 0.35) * 180
})
const scale = computed(() => 0.5 + 0.5 * Math.sin((Math.PI * flip.value) / 360))

const current = computed(() => recos.value[idx.value])


const backBase = ref('rgb(30 27 24)')

watch(
	current,
	async (r) => {
		if (!r?.cover_url) return
		const p = await getPalette(r.cover_url)
		if (p) backBase.value = p.a
	},
	{ immediate: true },
)

const tones = computed(() => makeTones(backBase.value))

const dateLabel = computed(() => {
	const d = current.value?.published_at
	return d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) : ''
})

const frontReco = computed(() => (t.value >= 0.5 ? recos.value[idx.value + 1] ?? current.value : current.value))

const scrollerHeight = computed(() => `${((recos.value.length - 1) * PER + PER * 0.65 + 1) * 100}vh`)

const inCard = computed(() => t.value > 0.3 && t.value < 0.7)
watch(inCard, (v) => { if (!v) active.value = null })

const links = computed(() => [
	{ key: 'apple', icon: 'simple-icons:applemusic', url: current.value?.apple_url },
	{ key: 'deezer', icon: 'simple-icons:deezer', url: current.value?.deezer_url },
	{ key: 'spotify', icon: 'simple-icons:spotify', url: current.value?.spotify_url },
].filter((l) => l.url))

function embed(key, url) {
	if (key === 'apple') {
		return url.includes('music.apple.com') ? url.replace('music.apple.com', 'embed.music.apple.com') : null
	}
	if (key === 'spotify') {
		const m = url.match(/open\.spotify\.com\/(?:intl-[a-z]+\/)?(track|album|playlist|artist)\/([A-Za-z0-9]+)/)
		return m ? `https://open.spotify.com/embed/${m[1]}/${m[2]}` : null
	}
	if (key === 'deezer') {
		const m = url.match(/deezer\.com\/(?:[a-z]{2}\/)?(track|album|playlist)\/(\d+)/)
		return m ? `https://widget.deezer.com/widget/dark/${m[1]}/${m[2]}` : null
	}
}

const activeSrc = computed(() => {
	const l = links.value.find((l) => l.key === active.value)
	return l ? embed(l.key, l.url) : null
})
const HEIGHTS = {
	spotify: { track: 80, other: 352 },
	deezer: { track: 150, other: 300 },
	apple: { track: 175, other: 450 },
}

const isTrackSrc = computed(() => /\/track\/|\/song\/|[?&]i=/.test(activeSrc.value ?? ''))

const playerHeight = computed(() => {
	const h = HEIGHTS[active.value]
	if (!h) return 152
	return isTrackSrc.value ? h.track : h.other
})

function toggle(key) {
	active.value = active.value === key ? null : key
}

async function flipToCard() {
	if (shuffling.value || busy.value) return
	if (performance.now() - lastUser < 300) return

	const shown = t.value >= 0.5 && idx.value < recos.value.length - 1 ? idx.value + 1 : idx.value
	const H = window.innerHeight * PER
	const target = (shown + 0.4) * H

	busy.value = true
	cancelled = false
	await animateScroll(window.scrollY, target, Math.max(1400, (Math.abs(target - window.scrollY) / H) * 3000))
	busy.value = false
}

watch(frontReco, (r) => {
	clearTimeout(bgTimer)
	bgTimer = setTimeout(async () => {
		const p = await getPalette(r?.cover_url)
		if (p) bg.value = p
	}, 300)
}, { immediate: true })

</script>

<template>
	<div class="scroller" :style="{ height: scrollerHeight }">
		<div v-if="menuOpen === false">
			<UButton icon="i-lucide-shuffle" color="neutral" variant="subtle" aria-label="Reco aléatoire"
				class="fixed top-4 right-16 z-10" :ui="{ leadingIcon: shuffling ? 'animate-spin' : '' }"
				@click="randomReco" />
			<UButton :icon="copied ? 'i-lucide-check' : 'i-lucide-link'" color="neutral" variant="subtle"
				aria-label="Copier le lien" class="fixed top-4 right-28 z-10" @click="copyLink" />
			<UButton icon="i-lucide-menu" color="neutral" variant="subtle" aria-label="Menu"
				class="fixed top-4 right-4 z-10" @click="menuOpen = true" />
		</div>
		<p v-if="!(isMobile && menuOpen)" class="counter">{{ idx + 1 }} / {{ recos.length }}</p>
		<USlideover v-model:open="menuOpen" side="right" title="Menu" description="Liste des recos"
			:content="{ onOpenAutoFocus: (e) => isMobile && e.preventDefault() }"
			:ui="{ header: 'hidden', title: 'sr-only', description: 'sr-only', body: 'pt-0 sm:pt-0' }">
			<template #body>
				<div class="sticky top-0 z-10 bg-default -mx-4 px-4 pt-4 pb-3 sm:-mx-6 sm:px-6 sm:pt-6">
					<div class="flex gap-2">
						<UInput v-model="search" icon="i-lucide-search" placeholder="Titre ou artiste" class="flex-1" />
						<UButton icon="i-lucide-list-filter"
							:label="selectedGenres.length ? String(selectedGenres.length) : undefined"
							:color="selectedGenres.length ? 'primary' : 'neutral'" variant="subtle"
							aria-label="Filtrer par style" @click="filterOpen = !filterOpen" />
						<UButton icon="i-lucide-x" color="neutral" variant="ghost" aria-label="Fermer"
							@click="menuOpen = false" />
					</div>
					<div v-if="filterOpen" class="flex flex-wrap gap-2 mt-3">
						<button v-for="g in usedGenres" :key="g.id" class="px-3 py-1 rounded-full border text-sm"
							:class="selectedGenres.includes(g.id)
								? 'bg-primary text-inverted border-primary'
								: 'border-default text-muted hover:bg-elevated'"
							@click="toggleGenre(g.id)">
							{{ g.name }}
						</button>
						<button v-if="selectedGenres.length" class="px-3 py-1 text-sm text-muted underline"
							@click="selectedGenres = []">
							Effacer
						</button>
						<p v-if="!usedGenres.length" class="text-sm text-muted">Aucun style pour l'instant.</p>
					</div>
				</div>
				<button v-for="r in filtered" :key="r.id"
					class="flex w-full items-center gap-3 p-2 rounded-lg text-left hover:bg-elevated"
					:class="{ 'bg-elevated': r.i === idx }" @click="goTo(r.i)">
					<img :src="r.cover_url" :alt="r.title" class="size-12 rounded object-cover" />
					<p class="truncate">{{ r.artist }}</p>
				</button>
				<p v-if="!filtered.length" class="text-muted">Aucune reco trouvée.</p>
			</template>
		</USlideover>
		<div v-if="current" class="stage" :style="{ '--bg-a': bg.a, '--bg-b': bg.b, ...tones }">
			<div class="card" :style="{ transform: `scale(${scale}) rotateY(${flip}deg)` }">
				<div class="face front" @click="flipToCard">
					<img :src="(shuffling ? rollCover : frontReco).cover_url" :alt="frontReco.title"
						:class="{ rolling: shuffling }" />
				</div>
				<div class="face back">
					<!-- <span class="date">{{ dateLabel }}</span> -->
					<img v-if="current.cover_url" :src="current.cover_url" :alt="current.title" class="thumb" />
					<h1>{{ current.title }}</h1>
					<p class="artist">{{ current.artist }}</p>
					<p class="desc">{{ current.description }}</p>
					<div class="players">
						<button v-for="l in links" :key="l.key" class="p-btn" :class="{ on: active === l.key }"
							@click="toggle(l.key)">
							<UIcon :name="l.icon" class="size-6" />
						</button>

						<button class="p-btn ml-auto" aria-label="Reco suivante"
							:disabled="busy || shuffling || idx >= recos.length - 1" @click="nextReco">
							<UIcon :name="busy ? 'i-lucide-loader-circle' : 'i-lucide-arrow-right'" class="size-6"
								:class="{ 'animate-spin': busy }" />
						</button>
					</div>
					<Transition name="player">
						<iframe v-if="activeSrc" :key="activeSrc" :src="activeSrc" width="100%" :height="playerHeight"
							frameborder="0" allow="encrypted-media" class="player">
						</iframe>
					</Transition>
				</div>
			</div>
			<p v-if="progress < 0.05" class="hint">Scroll ↓</p>
		</div>
	</div>
</template>

<style scoped>
.stage {
	position: sticky;
	top: 0;
	height: 100vh;
	display: grid;
	place-items: center;
	perspective: 1400px;
	overflow: hidden;
	background: radial-gradient(circle at 50% 40%, var(--bg-a), var(--bg-b) 85%);
	transition: --bg-a 1.5s ease, --bg-b 1.5s ease;
}

.card {
	--w: min(90vw, 30rem);
	--h: min(85vh, 38rem);
	position: relative;
	width: var(--w);
	height: var(--h);
	transform-style: preserve-3d;
	will-change: transform;
}

.face {
	position: absolute;
	inset: 0;
	backface-visibility: hidden;
}

.front {
	display: grid;
	place-items: center;
	cursor: pointer;
}

.front img {
	width: 100%;
	aspect-ratio: 1;
	object-fit: cover;
	border-radius: 12px;
	box-shadow: 0 20px 60px rgb(0 0 0 / 0.6);
	transition: transform 0.4s cubic-bezier(0.34, 1.56, 0.64, 1), filter 0.3s;
}

.front img.rolling {
	filter: blur(3px);
	transform: scale(0.96);
}

.back {
	transform: rotateY(180deg);
	display: flex;
	flex-direction: column;
	gap: 0.6rem;
	padding: 1.8rem;
	overflow: auto;
	background: linear-gradient(145deg, var(--back-1), var(--back-2));
	border-radius: 16px;
	outline: 2px solid color-mix(in srgb, var(--back-text) 40%, transparent);
	outline-offset: -0.7rem;
}

.thumb {
	width: 5rem;
	aspect-ratio: 1;
	object-fit: cover;
	border-radius: 8px;
}

.artist {
	color: var(--text-muted);
}

.desc {
	flex: 1;
	white-space: pre-line;
	overflow-wrap: anywhere;
}

.hint {
	position: absolute;
	bottom: 4rem;
	color: var(--text-muted);
}

.players {
	display: flex;
	gap: 0.75rem;
}

.p-btn {
	width: 2.75rem;
	aspect-ratio: 1;
	display: grid;
	place-items: center;
	border-radius: 999px;
	border: 1px solid color-mix(in srgb, var(--back-text) 35%, transparent);
	color: var(--back-text);
	transition: all 0.2s;
}

.p-btn:hover {
	background: color-mix(in srgb, var(--back-text) 18%, transparent);
	border-color: var(--back-text);
}

.p-btn.on {
	color: var(--back-2);
	background: var(--back-text);
	border-color: var(--back-text);
}

.player {
	border-radius: 12px;
}

.player-enter-active,
.player-leave-active {
	transition: opacity 0.3s, transform 0.3s;
}

.player-enter-from,
.player-leave-to {
	opacity: 0;
	transform: translateY(12px) scale(0.97);
}

.counter {
	position: fixed;
	top: 1.25rem;
	left: 1rem;
	z-index: 10;
	color: var(--text-muted);
	font-variant-numeric: tabular-nums;
	letter-spacing: 0.1em;
}

.date {
	position: absolute;
	top: 1.25rem;
	right: 1.5rem;
	font-size: 0.75rem;
	letter-spacing: 0.05em;
	color: var(--text-muted);
}

.p-btn:disabled {
	opacity: 0.35;
	pointer-events: none;
}
</style>