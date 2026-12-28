// Seeded, late-started ParticleSystem effects for Unity 6 (6.3 and 6.7 LTS).
//
// NOT COMPILED OR RUN: written from the Unity 6000.7 script reference, without
// an Editor. Compile it and check one effect before you rely on it.
//
// Contract: Seek() shows the effect as it is `ageSeconds` after the server
// event, seeded from the event, on the root system and its children. Then it
// keeps playing. Build the effect in the Editor with Play On Awake off.
using UnityEngine;

public static class VfxUnity
{
	/// <summary>Age in seconds from the render tick; negative means not yet.</summary>
	public static float Age(double renderTick, double eventTick, double tickRate) =>
		(float)((renderTick - eventTick) / tickRate);

	/// <returns>False when nothing should show: not started, or already over.</returns>
	public static bool Seek(ParticleSystem effect, uint seed, float ageSeconds)
	{
		effect.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
		var main = effect.main;
		if (ageSeconds < 0f) return false;
		if (!main.loop && ageSeconds >= main.duration + main.startLifetime.constantMax) return false;

		// One seed per system, in hierarchy order, so layers do not copy each other.
		var systems = effect.GetComponentsInChildren<ParticleSystem>(true);
		for (var i = 0; i < systems.Length; i++)
		{
			systems[i].useAutoRandomSeed = false;
			systems[i].randomSeed = unchecked(seed + (uint)i);
		}

		// restart: true. fixedTimeStep: true, so the frame rate cannot change it.
		effect.Simulate(ageSeconds, true, true, true);
		effect.Play(true);
		return true;
	}
}
