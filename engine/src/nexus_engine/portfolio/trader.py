"""Compatibilité : le trader de la phase 2 est devenu le NEXUS Core et ses agents (phase 5).

Voir nexus_engine.agents.core.
"""

from nexus_engine.agents.core import NexusCore, PortfolioStore, StepReport

Trader = NexusCore

__all__ = ["NexusCore", "PortfolioStore", "StepReport", "Trader"]
