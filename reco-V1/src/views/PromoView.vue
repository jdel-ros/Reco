<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { supabase } from '@/lib/supabase'
import { getPalette } from '@/lib/palette'

const TURNS = 3
const DURATION = 8000 
const REST = 0.7 
const ENTER_MS = 1800 

const CUT = 1700 
const TAIL = 3000 

const route = useRoute()

const reco = ref(null)
const angle = ref(0)
const state = ref('idle')
const bg = ref({ a: '#2a2520', b: '#141210' })
const entered = ref(false)
const settled = ref(false)

const TOTAL = computed(() => 360 * TURNS + 180)

const tones = computed(() => {
	const [r, g, b] = (bg.value.a.match(/\d+/g) || [30, 27, 24]).map((n) => n / 255)
	const max = Math.max(r, g, b)
	const min = Math.min(r, g, b)
	const d = max - min
	let h = 0
	if (d) {
		if (max === r) h = ((g - b) / d) % 6
		else if (max === g) h = (b - r) / d + 2
		else h = (r - g) / d + 4
	}
	h = Math.round(h * 60 + 360) % 360
		const sv = max ? d / max : 0 
	const sat = Math.round(Math.min(0.7, sv * 1.2) * 100)
	return {
		'--back-1': `hsl(${h} ${sat}% 34%)`,
		'--back-2': `hsl(${h} ${sat}% 20%)`,
		'--back-edge': `hsl(${h} ${sat}% 48%)`,
		'--back-text': `hsl(${h} ${Math.min(Math.round(sat * 1.1), 80)}% 72%)`,
	}
})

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

async function enter() {
	entered.value = false
	settled.value = true 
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

	await new Promise((resolve) => {
		const img = new Image()
		img.onload = img.onerror = resolve
		img.src = reco.value.cover_url
	})

	try {
		bg.value = await getPalette(reco.value.cover_url)
	} catch {
	}

	enter()
})
</script>

<template>
	<div
		class="promo"
		:style="{ '--bg-a': bg.a, '--bg-b': bg.b, ...tones }"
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
	background: linear-gradient(145deg, var(--back-1), var(--back-2));
}

.back::after {
	content: '';
	position: absolute;
	inset: 6%;
	border: 2px solid var(--back-text);
	border-radius: 10px;
	opacity: 0.7;
	pointer-events: none;
}

.name {
	margin: 0;
	font-family: var(--font-display);
	font-size: 3rem;
	color: var(--back-text);
	text-shadow: 0 2px 12px var(--back-2);
}
</style>