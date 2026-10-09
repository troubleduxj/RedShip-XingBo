"""LLM narrative layer (be-m3). Reads frozen views and value objects only; never writes state.

Allowed imports: standard library, jsonschema, yaml, httpx and ..config / ..tags /
..memory_system / ..hashrng / ..state_store (StateView only). See be-m3 plan §2 and §6.
"""
