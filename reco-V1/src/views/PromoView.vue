<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { supabase } from '@/lib/supabase'
import { getPalette } from '@/lib/palette'

const TURNS = 3 // tours complets avant d'arriver sur le dos
const DURATION = 8000 // durée de la courbe d'origine (sert au début du spin)
const REST = 0.7 // taille de la cover au repos
const ENTER_MS = 1800 // arrivée de la cover

const CUT = 1700 // jusqu'ici, la rotation est identique à avant
const TAIL = 3000 // durée de la fin (avant : environ 6300 ms)

const route = useRoute()

const reco = ref(null)
const angle = ref(0)
const state = ref('idle') // idle | spinning | done
const bg = ref({ a: '#2a2520', b: '#141210' })
const entered = ref(false)
const settled = ref(false)

const TOTAL = computed(() => 360 * TURNS + 180)

// Ta courbe d'origine, recalculée à la main
function bezier(x1, y1, x2, y2) {
	return (x) => {
		let lo = 0
		let hi = 1
		for (let i = 0; i < 30; i++) {
			const m = (lo + hi) / 2
			const bx = 3 * (1 - m) ** 2 * m * x1 + 3 * (1 - m) * m ** 2 * x2 + m ** 3
			bx < x ? (lo = m) : (hi = m)
		}
		const m = (lo + hi) / 2
		return 3 * (1 - m) ** 2 * m * y1 + 3 * (1 - m) * m ** 2 * y2 + m ** 3
	}
}
const orig = bezier(0.12, 0.6, 0.15, 1)
const easeOut = (x) => 1 - (1 - x) ** 3

function spinTo(total) {
	return new Promise((resolve) => {
		const start = performance.now()
		const a1 = total * orig(CUT / DURATION)
		const step = (now) => {
			const t = now - start
			angle.value = t < CUT
				? total * orig(t / DURATION)
				: a1 + (total - a1) * easeOut(Math.min((t - CUT) / TAIL, 1))
			t < CUT + TAIL ? requestAnimationFrame(step) : resolve()
		}
		requestAnimationFrame(step)
	})
}

const cardStyle = computed(() => ({
	opacity: entered.value ? 1 : 0,
	transform: `scale(${!entered.value ? 0.15 : REST + (1 - REST) * (angle.value / TOTAL.value)}) rotateY(${angle.value}deg)`,
	transition: settled.value
		? 'none'
		: `transform ${ENTER_MS}ms cubic-bezier(0.2, 0.9, 0.25, 1), opacity 900ms ease`,
}))

// La cover arrive du fond, sans rebond
async function enter() {
	entered.value = false
	settled.value = true // pas de transition pendant la remise à zéro
	await nextTick()
	requestAnimationFrame(() => {
		requestAnimationFrame(() => {
			settled.value = false
			entered.value = true
			setTimeout(() => {
				settled.value = true
			}, ENTER_MS)
		})
	})
}

async function play() {
	if (state.value === 'spinning' || !settled.value) return

	// Un clic une fois terminé remet tout à zéro, et la cover arrive à nouveau
	if (state.value === 'done') {
		angle.value = 0
		state.value = 'idle'
		enter()
		return
	}

	state.value = 'spinning'
	await spinTo(TOTAL.value)
	state.value = 'done'
}

onMounted(async () => {
	const id = route.query.reco
	let query = supabase.from('recommendations').select('*')

	query = id
		? query.eq('id', id)
		: query
				.lte('published_at', new Date().toISOString())
				.order('published_at', { ascending: false })

	const { data } = await query.limit(1)
	reco.value = data?.[0] ?? null
	if (!reco.value) return

	// On précharge la cover pour qu'elle soit prête quand elle arrive
	await new Promise((resolve) => {
		const img = new Image()
		img.onload = img.onerror = resolve
		img.src = reco.value.cover_url
	})

	try {
		bg.value = await getPalette(reco.value.cover_url)
	} catch {
		/* on garde les couleurs par défaut */
	}

	enter()
})
</script>

<template>
	<div
		class="promo"
		:style="{ '--bg-a': bg.a, '--bg-b': bg.b }"
		@click="play"
	>
		<div v-if="reco" class="card" :style="cardStyle">
			<div class="face front">
				<img :src="reco.cover_url" :alt="reco.title" />
			</div>
			<div class="face back">
				<p class="name">Encore</p>
			</div>
		</div>
	</div>
</template>

<style scoped>
.promo {
	min-height: 100dvh;
	display: grid;
	place-items: center;
	overflow: hidden;
	perspective: 1400px;
	cursor: pointer;
	background: radial-gradient(circle at 50% 40%, var(--bg-a), var(--bg-b) 75%);
	transition: --bg-a 0.8s ease, --bg-b 0.8s ease;
}

.card {
	position: relative;
	width: min(78vw, 60dvh);
	aspect-ratio: 1;
	transform-style: preserve-3d;
	will-change: transform;
}

.face {
	position: absolute;
	inset: 0;
	border-radius: 16px;
	overflow: hidden;
	backface-visibility: hidden;
	-webkit-backface-visibility: hidden;
	box-shadow: 0 30px 80px rgba(0, 0, 0, 0.5);
}

.front img {
	width: 100%;
	height: 100%;
	object-fit: cover;
	display: block;
}

.back {
	transform: rotateY(180deg);
	display: grid;
	place-items: center;
	background: var(--surface);
	border: 1px solid var(--border);
}

.name {
	margin: 0;
	font-family: var(--font-display);
	font-size: 3rem;
	color: var(--accent);
}
</style>