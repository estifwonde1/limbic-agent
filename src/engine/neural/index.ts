export {
  cloneNeuralNetworkState,
  computeNeuromodulators,
  createInitialNeuralNetwork,
  MAX_SYNAPSE_WEIGHT,
  MIN_SYNAPSE_WEIGHT,
  NEURAL_PROPAGATION_STEPS,
  NEURON_LABEL_MAP,
  NEURON_SPECS,
  propagateNeuralNetwork,
  summarizeNeuralTelemetry,
  type NeuronSpec,
} from "./network";
export {
  applyHebbianPlasticity,
  type HebbianPlasticityInput,
  type HebbianPlasticityResult,
} from "./plasticity";
export {
  MAX_ACTIVE_SYNAPSES,
  MIN_SYNAPSE_AGE_FOR_PRUNE,
  runStructuralRegeneration,
  SYNAPSE_PRUNE_WEIGHT_THRESHOLD,
  type RegenerationInput,
  type RegenerationResult,
} from "./regeneration";
export type {
  DominantPathwayKind,
  DominantPathwaySummary,
  NeuralIntentReadout,
  NeuralLayer,
  NeuralNetworkState,
  NeuralSensoryInput,
  NeuralSynapse,
  NeuralTelemetry,
  Neuromodulators,
  NeuronId,
  NeuronNode,
  RegenerationStatus,
  SynapseTag,
} from "./types";
