<script setup>
import { ref, computed, onMounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { supabase } from '@/lib/supabase'
import { getPalette } from '@/lib/palette'

const TURNS = 3 // nombre de tours complets avant de s'arrêter
const DURATION = 8000 // durée totale des tours en ms
const REST = 0.7 // taille de la cover au repos (1 = taille maximale)
const ENTER_MS = 1800 // durée de l'arrivée de la cover

const route = useRoute()
const reco = ref(null)
const angle = ref(0)
const animate = ref(false)
const state = ref('idle') // idle, spinning, done
const bg = ref({ a: '#141210', b: '#141210' })
const entered = ref(false)
const settled = ref(true)

const cardStyle = computed(() => ({
	opacity: entered.value ? 1 : 0,
	transform: `scale(${!entered.value ? 0.15 : angle.value ? 1 : REST}) rotateY(${angle.value}deg)`,
	transition: animate.value
		? `transform ${DURATION}ms cubic-bezier(0.12, 0.6, 0.15, 1)`
		: settled.value
			? 'none'
			: `transform ${ENTER_MS}ms cubic-bezier(0.2, 0.9, 0.25, 1), opacity 900ms ease`,
}))

// Remet la cover petite et invisible, puis la fait arriver
async function enter() {
	entered.value = false
	settled.value = true
	await nextTick()
	requestAnimationFrame(() => requestAnimationFrame(() => {
		settled.value = false
		entered.value = true
		setTimeout(() => { settled.value = true }, ENTER_MS)
	}))
}

onMounted(async () => {
	let q = supabase.from('recommendations').select('*').lte('published_at', new Date().toISOString())
	q = route.query.reco
		? q.eq('id', route.query.reco)
		: q.order('published_at', { ascending: false }).limit(1)
	const { data } = await q
	reco.value = data?.[0] ?? null
	if (!reco.value) return

	if (reco.value.cover_url) {
		// On attend que l'image soit chargée pour qu'elle n'apparaisse pas à moitié
		await new Promise((resolve) => {
			const img = new Image()
			img.onload = img.onerror = resolve
			img.src = reco.value.cover_url
		})
		const p = await getPalette(reco.value.cover_url)
		if (p) bg.value = p
	}

	await nextTick()
	enter()
})

async function play() {
	if (state.value === 'spinning' || !settled.value) return

	// Un clic une fois terminé remet tout à zéro, et la cover arrive à nouveau
	if (state.value === 'done') {
		animate.value = false
		angle.value = 0
		state.value = 'idle'
		enter()
		return
	}

	state.value = 'spinning'
	animate.value = true
	await nextTick()
	angle.value = 360 * TURNS + 180 // le +180 arrête la carte sur sa face arrière
	setTimeout(() => { state.value = 'done' }, DURATION)
}
</script>

<template>
	<div class="promo" :style="{ '--bg-a': bg.a, '--bg-b': bg.b }" @click="play">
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
	height: 100dvh;
	display: grid;
	place-items: center;
	perspective: 1400px;
	overflow: hidden;
	cursor: pointer;
	background: radial-gradient(circle at 50% 40%, var(--bg-a), var(--bg-b) 85%);
}

.card {
	--size: min(80vw, 28rem);
	position: relative;
	width: var(--size);
	height: var(--size);
	transform-style: preserve-3d;
	will-change: transform;
}

.face {
	position: absolute;
	inset: 0;
	backface-visibility: hidden;
}

.front img {
	width: 100%;
	height: 100%;
	object-fit: cover;
	border-radius: 12px;
	box-shadow: 0 20px 60px rgb(0 0 0 / 0.6);
}

.back {
	transform: rotateY(180deg);
	display: flex;
	flex-direction: column;
	align-items: center;
	padding-top: 2.5rem;
	gap: 0.75rem;
	background: var(--surface);
	border: 1px solid var(--border);
	border-radius: 16px;
	box-shadow: 0 20px 60px rgb(0 0 0 / 0.6);
}

.name {
	font-family: var(--font-display);
	font-size: 3rem;
	font-weight: 600;
	letter-spacing: 0.04em;
	line-height: 1;
	color: var(--accent);
}

.rule {
	width: 3rem;
	height: 1px;
	background: var(--accent);
	opacity: 0.6;
}
</style>