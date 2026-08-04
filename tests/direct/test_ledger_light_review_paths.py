import json


CONTRACT = "backend/ledger-light.py"
GEN = 10**18
SOURCE_A = "https://registry.example.org/charities/help-2026"
SOURCE_B = "https://audits.example.net/reports/help-2026"


def _hex(addr):
    from genlayer.py.types import Address

    return addr.as_hex if hasattr(addr, "as_hex") else Address(addr).as_hex


def _deploy(direct_vm, direct_deploy, owner):
    direct_vm.sender = owner
    direct_vm.value = 0
    return direct_deploy(CONTRACT)


def _register(contract, direct_vm, addr, name):
    direct_vm.sender = addr
    direct_vm.value = 0
    contract.register_charity(name)


def _fund(contract, direct_vm, charity, amount=GEN):
    direct_vm.sender = charity
    direct_vm.value = amount
    dossier_id = contract.fund_matching("Emergency Relief 2026")
    direct_vm.value = 0
    return int(dossier_id)


def _mock_sources(direct_vm):
    body_a = (
        "Official charity registry filing for Emergency Relief 2026. "
        "Programme spend 850 GEN, administration and fundraising overhead 100 GEN."
    )
    body_b = (
        "Independent audit report for Emergency Relief 2026 confirms the same "
        "period, programme spend, and overhead categories."
    )
    direct_vm.mock_web(SOURCE_A.replace(".", r"\."), {"status": 200, "body": body_a})
    direct_vm.mock_web(SOURCE_B.replace(".", r"\."), {"status": 200, "body": body_b})


def _mock_audit(direct_vm, overhead_pct=10, corroborated=True):
    direct_vm.mock_llm(
        r"[\s\S]*humanitarian ledger auditor[\s\S]*",
        json.dumps(
            {
                "corroborated": corroborated,
                "sources_confirmed": 2 if corroborated else 1,
                "overhead_pct": overhead_pct,
                "verification_summary": "Both fetched sources confirm charity, period, amounts, and categories.",
                "rationale": "Overhead is externally confirmed and below the efficient threshold.",
            }
        ),
    )


def _submit(contract, direct_vm, charity, dossier_id):
    direct_vm.sender = charity
    contract.submit_reports(
        dossier_id,
        (
            "Emergency Relief 2026 report: programme spend 850 GEN, "
            "administration and fundraising overhead 100 GEN."
        ),
        SOURCE_A + "\n" + SOURCE_B,
    )


def _audit_and_blend(contract, direct_vm, dossier_id, overhead_pct=10, corroborated=True):
    _mock_sources(direct_vm)
    _mock_audit(direct_vm, overhead_pct=overhead_pct, corroborated=corroborated)
    contract.audit(dossier_id)
    contract.blend_attestations(dossier_id)
    direct_vm.clear_mocks()


def _capture_transfers(direct_vm):
    calls = []

    def hook(_vm, request):
        calls.append(request)
        return None

    direct_vm._gl_call_hook = hook
    return calls


def test_external_evidence_is_required_and_public_https(direct_vm, direct_deploy, direct_owner, direct_alice):
    contract = _deploy(direct_vm, direct_deploy, direct_owner)
    _register(contract, direct_vm, direct_alice, "Help Charity")
    dossier_id = _fund(contract, direct_vm, direct_alice)

    direct_vm.sender = direct_alice
    with direct_vm.expect_revert("evidence sources must use https://"):
        contract.submit_reports(
            dossier_id,
            "Emergency Relief 2026 report with enough financial detail to audit.",
            "http://registry.example.org/report\nhttps://audits.example.net/report",
        )

    with direct_vm.expect_revert("evidence sources must use independent hosts"):
        contract.submit_reports(
            dossier_id,
            "Emergency Relief 2026 report with enough financial detail to audit.",
            "https://same.example.org/a\nhttps://same.example.org/b",
        )

    _submit(contract, direct_vm, direct_alice, dossier_id)
    card = contract.get_dossier(dossier_id)
    assert card["status"] == 1
    assert SOURCE_A in card["evidence_urls"]
    assert card["evidence_digest"] != ""


def test_core_lifecycle_views_and_release_transfer_retry(direct_vm, direct_deploy, direct_owner, direct_alice, direct_bob):
    contract = _deploy(direct_vm, direct_deploy, direct_owner)
    _register(contract, direct_vm, direct_alice, "Help Charity")
    _register(contract, direct_vm, direct_bob, "Peer Charity")

    dossier_id = _fund(contract, direct_vm, direct_alice)
    _submit(contract, direct_vm, direct_alice, dossier_id)

    direct_vm.sender = direct_bob
    attestation_id = int(contract.attest_peer(dossier_id, 12, "Numbers match the independent source."))
    assert contract.get_attestation(attestation_id)["weight_bps"] == 500

    direct_vm.sender = direct_alice
    _audit_and_blend(contract, direct_vm, dossier_id, overhead_pct=10, corroborated=True)
    card = contract.get_dossier(dossier_id)
    assert card["status"] == 3
    assert card["ruling"] == "EFFICIENT"
    assert card["evidence_corroborated"] is True

    for _ in range(3):
        direct_vm.sender = direct_owner
        contract.advance_epoch()

    def fail_transfer(_vm, _request):
        raise RuntimeError("simulated release transfer failure")

    direct_vm.sender = direct_alice
    direct_vm._gl_call_hook = fail_transfer
    with direct_vm.expect_revert("simulated release transfer failure"):
        contract.release(dossier_id)
    assert contract.get_dossier(dossier_id)["status"] == 3
    assert contract.get_pool_balance() == str(GEN)

    transfers = _capture_transfers(direct_vm)
    result = contract.release(dossier_id)
    assert result["amount_wei"] == str(GEN)
    assert len(transfers) == 1
    assert contract.get_dossier(dossier_id)["status"] == 4
    assert contract.get_pool_balance() == "0"
    assert contract.list_dossiers() == [dossier_id]
    assert _hex(direct_alice) in contract.list_profiles()
    assert contract.list_dossiers_of(_hex(direct_alice)) == [dossier_id]
    assert contract.get_counts().split("||")[2] == "1"


def test_challenge_success_payout_is_retryable_before_state_finalises(direct_vm, direct_deploy, direct_owner, direct_alice, direct_bob):
    contract = _deploy(direct_vm, direct_deploy, direct_owner)
    _register(contract, direct_vm, direct_alice, "Help Charity")
    _register(contract, direct_vm, direct_bob, "Whistleblower Org")

    dossier_id = _fund(contract, direct_vm, direct_alice, amount=10_000)
    _submit(contract, direct_vm, direct_alice, dossier_id)

    direct_vm.sender = direct_alice
    _audit_and_blend(contract, direct_vm, dossier_id, overhead_pct=10, corroborated=True)

    direct_vm.sender = direct_bob
    direct_vm.value = 1_000
    challenge_id = int(contract.challenge_dossier(dossier_id, "External source contradicts the overhead claim."))
    direct_vm.value = 0
    assert contract.get_challenge(challenge_id)["resolved"] is False

    _mock_sources(direct_vm)
    _mock_audit(direct_vm, overhead_pct=90, corroborated=True)

    def fail_transfer(_vm, _request):
        raise RuntimeError("simulated challenge payout failure")

    direct_vm._gl_call_hook = fail_transfer
    with direct_vm.expect_revert("simulated challenge payout failure"):
        contract.resolve_challenge(challenge_id)
    assert contract.get_challenge(challenge_id)["resolved"] is False
    assert contract.get_dossier(dossier_id)["status"] == 5
    assert contract.get_pool_balance() == "11000"

    transfers = _capture_transfers(direct_vm)
    result = contract.resolve_challenge(challenge_id)
    assert result["overturned"] is True
    assert len(transfers) == 1
    assert contract.get_challenge(challenge_id)["resolved"] is True
    assert contract.get_challenge(challenge_id)["succeeded"] is True
    assert contract.get_dossier(dossier_id)["status"] == 6
    assert contract.get_counts().split("||")[3] == "1"
    direct_vm.clear_mocks()


def test_admin_controls_and_uncorroborated_audit_blocks_release(direct_vm, direct_deploy, direct_owner, direct_alice, direct_bob):
    contract = _deploy(direct_vm, direct_deploy, direct_owner)
    _register(contract, direct_vm, direct_alice, "Help Charity")

    with direct_vm.prank(direct_bob):
        with direct_vm.expect_revert("only admin can advance epoch"):
            contract.advance_epoch()

    direct_vm.sender = direct_owner
    from genlayer.py.types import Address

    contract.set_admin(Address(direct_bob))
    direct_vm.sender = direct_bob
    assert contract.advance_epoch() == 1

    dossier_id = _fund(contract, direct_vm, direct_alice)
    _submit(contract, direct_vm, direct_alice, dossier_id)
    direct_vm.sender = direct_alice
    _audit_and_blend(contract, direct_vm, dossier_id, overhead_pct=10, corroborated=False)

    for _ in range(3):
        direct_vm.sender = direct_bob
        contract.advance_epoch()

    direct_vm.sender = direct_alice
    with direct_vm.expect_revert("wasteful ledger"):
        contract.release(dossier_id)
