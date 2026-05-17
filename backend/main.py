from rdkit import Chem
from rdkit.Chem import Descriptors
from rdkit.Chem import Crippen
from rdkit.Chem import rdMolDescriptors
from fastapi import FastAPI
from pydantic import BaseModel
from fastapi.middleware.cors import CORSMiddleware

app = FastAPI(title="Chem Editor Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class SmilesRequest(BaseModel):
    smiles: str

def count_smarts(mol, smarts):
    pattern = Chem.MolFromSmarts(smarts)
    if pattern is None:
        return 0
    return len(mol.GetSubstructMatches(pattern))


def get_functional_groups(mol):
    groups = {
        "aromatic_ring": rdMolDescriptors.CalcNumAromaticRings(mol),
        "ether": count_smarts(mol, "[OD2]([#6])[#6]"),
        "alcohol": count_smarts(mol, "[OX2H][#6]"),
        "carbonyl": count_smarts(mol, "[CX3]=[OX1]"),
        "ester": count_smarts(mol, "[CX3](=O)[OX2][#6]"),
        "amide": count_smarts(mol, "[NX3][CX3](=O)[#6]"),
        "amine": count_smarts(mol, "[NX3;H2,H1,H0;!$(NC=O)]"),
        "carboxylic_acid": count_smarts(mol, "[CX3](=O)[OX2H1]"),
        "halogen": count_smarts(mol, "[F,Cl,Br,I]"),
        "nitrile": count_smarts(mol, "[CX2]#N"),
        "sulfone_sulfoxide": count_smarts(mol, "[SX4,SX3](=O)")
    }
    return groups

SOLVENT_ANCHORS = [
    {"name": "n-pentane", "d": 14.5, "p": 0.0, "h": 0.0},
    {"name": "n-hexane", "d": 14.9, "p": 0.0, "h": 0.0},
    {"name": "n-heptane", "d": 15.3, "p": 0.0, "h": 0.0},
    {"name": "cyclohexane", "d": 16.8, "p": 0.0, "h": 0.2},
    {"name": "benzene", "d": 18.4, "p": 0.0, "h": 2.0},
    {"name": "toluene", "d": 18.0, "p": 1.4, "h": 2.0},
    {"name": "xylene", "d": 17.8, "p": 1.0, "h": 3.1},

    {"name": "diethyl ether", "d": 14.5, "p": 2.9, "h": 4.6},
    {"name": "1,4-dioxane", "d": 17.5, "p": 1.8, "h": 9.0},
    {"name": "THF", "d": 16.8, "p": 5.7, "h": 8.0},
    {"name": "anisole", "d": 17.8, "p": 4.1, "h": 6.7},

    {"name": "ethyl acetate", "d": 15.8, "p": 5.3, "h": 7.2},
    {"name": "butyl acetate", "d": 15.8, "p": 3.7, "h": 6.3},
    {"name": "acetone", "d": 15.5, "p": 10.4, "h": 7.0},
    {"name": "MEK", "d": 16.0, "p": 9.0, "h": 5.1},
    {"name": "MIBK", "d": 15.3, "p": 6.1, "h": 4.1},
    {"name": "cyclohexanone", "d": 17.8, "p": 8.4, "h": 5.1},

    {"name": "chloroform", "d": 17.8, "p": 3.1, "h": 5.7},
    {"name": "dichloromethane", "d": 17.0, "p": 7.3, "h": 7.1},
    {"name": "chlorobenzene", "d": 19.0, "p": 4.3, "h": 2.0},

    {"name": "acetonitrile", "d": 15.3, "p": 18.0, "h": 6.1},
    {"name": "benzonitrile", "d": 18.8, "p": 12.0, "h": 4.0},
    {"name": "nitrobenzene", "d": 20.0, "p": 8.6, "h": 4.1},

    {"name": "DMF", "d": 17.4, "p": 13.7, "h": 11.3},
    {"name": "DMAc", "d": 16.8, "p": 11.5, "h": 10.2},
    {"name": "NMP", "d": 18.0, "p": 12.3, "h": 7.2},
    {"name": "DMSO", "d": 18.4, "p": 16.4, "h": 10.2},
    {"name": "sulfolane", "d": 20.3, "p": 18.2, "h": 8.5},

    {"name": "methanol", "d": 14.7, "p": 12.3, "h": 22.3},
    {"name": "ethanol", "d": 15.8, "p": 8.8, "h": 19.4},
    {"name": "1-propanol", "d": 16.0, "p": 6.8, "h": 17.4},
    {"name": "IPA", "d": 15.8, "p": 6.1, "h": 16.4},
    {"name": "1-butanol", "d": 16.0, "p": 5.7, "h": 15.8},
    {"name": "benzyl alcohol", "d": 18.4, "p": 6.3, "h": 13.7},

    {"name": "ethylene glycol", "d": 17.0, "p": 11.0, "h": 26.0},
    {"name": "glycerol", "d": 17.4, "p": 12.1, "h": 29.3},
    {"name": "water", "d": 15.5, "p": 16.0, "h": 42.3},

    {"name": "formic acid", "d": 14.6, "p": 10.0, "h": 14.0},
    {"name": "acetic acid", "d": 14.5, "p": 8.0, "h": 13.5},
    {"name": "pyridine", "d": 19.0, "p": 8.8, "h": 5.9},
    {"name": "aniline", "d": 19.4, "p": 5.1, "h": 10.2},
]

def estimate_pseudo_hsp(mol, descriptors, groups):
    mw = descriptors["mw"]
    logp = descriptors["logp"]
    tpsa = descriptors["tpsa"]
    hbd = descriptors["hbd"]
    hba = descriptors["hba"]
    rot_bonds = descriptors["rot_bonds"]
    aromatic_rings = descriptors["aromatic_rings"]
    fraction_csp3 = descriptors["fraction_csp3"]
    hetero_atoms = descriptors["hetero_atoms"]

    contributors = {
        "dispersion": [],
        "polar": [],
        "hydrogen_bond": []
    }

    dispersion_score = 10.0
    polar_score = 0.0
    hydrogen_score = 0.0

    # δD-like: 分散力
    dispersion_score += min(mw / 100, 4.0)
    dispersion_score += aromatic_rings * 2.0
    dispersion_score += max(logp, 0) * 1.2
    dispersion_score += fraction_csp3 * 1.0

    if aromatic_rings > 0:
        contributors["dispersion"].append("aromatic ring")
    if logp > 1:
        contributors["dispersion"].append("hydrophobic / high LogP")
    if fraction_csp3 > 0.5:
        contributors["dispersion"].append("aliphatic sp3 carbon")

    # δP-like: 極性
    polar_score += tpsa / 12
    polar_score += hetero_atoms * 0.8
    polar_score += groups.get("carbonyl", 0) * 1.8
    polar_score += groups.get("ester", 0) * 1.2
    polar_score += groups.get("nitrile", 0) * 2.2
    polar_score += groups.get("sulfone_sulfoxide", 0) * 3.0

    if groups.get("carbonyl", 0) > 0:
        contributors["polar"].append("carbonyl")
    if groups.get("ester", 0) > 0:
        contributors["polar"].append("ester")
    if groups.get("ether", 0) > 0:
        contributors["polar"].append("ether")
    if groups.get("nitrile", 0) > 0:
        contributors["polar"].append("nitrile")
    if groups.get("sulfone_sulfoxide", 0) > 0:
        contributors["polar"].append("sulfone/sulfoxide")

    # δH-like: 水素結合性
    hydrogen_score += hbd * 3.0
    hydrogen_score += hba * 1.2
    hydrogen_score += groups.get("alcohol", 0) * 2.5
    hydrogen_score += groups.get("amide", 0) * 3.0
    hydrogen_score += groups.get("carboxylic_acid", 0) * 4.0
    hydrogen_score += groups.get("amine", 0) * 1.5

    if groups.get("alcohol", 0) > 0:
        contributors["hydrogen_bond"].append("alcohol / OH")
    if groups.get("amide", 0) > 0:
        contributors["hydrogen_bond"].append("amide")
    if groups.get("carboxylic_acid", 0) > 0:
        contributors["hydrogen_bond"].append("carboxylic acid")
    if groups.get("amine", 0) > 0:
        contributors["hydrogen_bond"].append("amine")
    if hba > 0:
        contributors["hydrogen_bond"].append("H-bond acceptor")

    # HSP風スケールへ変換
    delta_d = 14.5 + dispersion_score * 0.45
    delta_p = min(polar_score * 0.9, 18.0)
    delta_h = min(hydrogen_score * 0.85, 25.0)
    delta_total = (
    delta_d**2 +
    delta_p**2 +
    delta_h**2
    ) ** 0.5

    reliability = "High"
    reliability_reasons = []

    if mw > 600:
        reliability = "Low"
        reliability_reasons.append("large molecule")
    elif mw > 300:
        reliability = "Medium"
        reliability_reasons.append("medium-large molecule")

    if rot_bonds > 10:
        reliability = "Low"
        reliability_reasons.append("high flexibility")
    elif rot_bonds > 6 and reliability == "High":
        reliability = "Medium"
        reliability_reasons.append("moderate flexibility")

    if hbd + hba > 8:
        reliability = "Low"
        reliability_reasons.append("strong/multiple hydrogen bonding sites")
    elif hbd + hba > 4 and reliability == "High":
        reliability = "Medium"
        reliability_reasons.append("multiple polar sites")

    return {
        "dispersion_score": round(dispersion_score, 2),
        "polar_score": round(polar_score, 2),
        "hydrogen_bond_score": round(hydrogen_score, 2),
        "delta_d_star": round(delta_d, 2),
        "delta_p_star": round(delta_p, 2),
        "delta_h_star": round(delta_h, 2),
        "delta_total_star": round(delta_total, 2),
        "reliability": reliability,
        "reliability_reasons": reliability_reasons,
        "contributors": contributors
    }


def hansen_distance(d1, p1, h1, d2, p2, h2):
    return (
        4 * (d1 - d2) ** 2 +
        (p1 - p2) ** 2 +
        (h1 - h2) ** 2
    ) ** 0.5

def apply_anchor_correction(delta_d, delta_p, delta_h):
    corrected_d = 0.72 * delta_d + 1.35
    corrected_p = 0.90 * delta_p - 0.20
    corrected_h = 1.85 * delta_h + 3.40

    corrected_total = (
        corrected_d**2 +
        corrected_p**2 +
        corrected_h**2
    ) ** 0.5

    return {
        "delta_d_anchor": round(corrected_d, 2),
        "delta_p_anchor": round(corrected_p, 2),
        "delta_h_anchor": round(corrected_h, 2),
        "delta_total_anchor": round(corrected_total, 2)
    }

def apply_functional_group_correction(anchor_hsp, groups):
    corrected_d = anchor_hsp["delta_d_anchor"]
    corrected_p = anchor_hsp["delta_p_anchor"]
    corrected_h = anchor_hsp["delta_h_anchor"]

    correction_notes = []

    if (
        groups.get("aromatic_ring", 0) == 0
        and groups.get("ether", 0) == 0
        and groups.get("alcohol", 0) == 0
        and groups.get("carbonyl", 0) == 0
        and groups.get("ester", 0) == 0
        and groups.get("amide", 0) == 0
        and groups.get("amine", 0) == 0
        and groups.get("carboxylic_acid", 0) == 0
        and groups.get("halogen", 0) == 0
        and groups.get("nitrile", 0) == 0
        and groups.get("sulfone_sulfoxide", 0) == 0
    ):
        corrected_h -= 3.0
        if corrected_h < 0:
            corrected_h = 0
        correction_notes.append("hydrocarbon: δH adjusted toward 0")
    
    if groups.get("ether", 0) > 0 and groups.get("ester", 0) == 0:
        corrected_p += 4.0
        corrected_h += 2.0
        correction_notes.append("ether: δP +4.0, δH +2.0")
    
    if groups.get("alcohol", 0) > 0:
        corrected_p += 5.0
        corrected_h += 4.0
        correction_notes.append("alcohol: δP +5.0, δH +4.0")

    if groups.get("nitrile", 0) > 0:
        corrected_p += 13.0
        correction_notes.append("nitrile: δP +13.0")

    if groups.get("carbonyl", 0) > 0 and groups.get("ester", 0) == 0 and groups.get("amide", 0) == 0:
        corrected_p += 6.5
        corrected_h += 1.5
        correction_notes.append("ketone/aldehyde: δP +6.5, δH +1.5")

    if groups.get("amide", 0) > 0:
        corrected_p += 7.0
        corrected_h += 1.0
        correction_notes.append("amide: δP +7.0, δH +1.0")

    if groups.get("sulfone_sulfoxide", 0) > 0:
        corrected_p += 10.0
        corrected_h += 2.0
        correction_notes.append("sulfone/sulfoxide: δP +10.0, δH +2.0")

    corrected_total = (
        corrected_d**2 +
        corrected_p**2 +
        corrected_h**2
    ) ** 0.5

    return {
        "delta_d_final": round(corrected_d, 2),
        "delta_p_final": round(corrected_p, 2),
        "delta_h_final": round(corrected_h, 2),
        "delta_total_final": round(corrected_total, 2),
        "correction_notes": correction_notes
    }

def get_nearest_solvent_anchors(delta_d, delta_p, delta_h, limit=5):
    results = []

    for solvent in SOLVENT_ANCHORS:
        ra = hansen_distance(
            delta_d,
            delta_p,
            delta_h,
            solvent["d"],
            solvent["p"],
            solvent["h"]
        )

        results.append({
            "name": solvent["name"],
            "delta_d": solvent["d"],
            "delta_p": solvent["p"],
            "delta_h": solvent["h"],
            "ra": round(ra, 2)
        })

    return sorted(results, key=lambda x: x["ra"])[:limit]

@app.get("/")
def root():
    return {"message": "Chem Editor Backend is running"}


@app.post("/analyze")
def analyze(req: SmilesRequest):
    mol = Chem.MolFromSmiles(req.smiles)

    if mol is None:
        return {"error": "Invalid SMILES"}

    mw = Descriptors.MolWt(mol)
    logp = Crippen.MolLogP(mol)
    tpsa = rdMolDescriptors.CalcTPSA(mol)
    formula = rdMolDescriptors.CalcMolFormula(mol)

    hbd = rdMolDescriptors.CalcNumHBD(mol)
    hba = rdMolDescriptors.CalcNumHBA(mol)
    rot_bonds = rdMolDescriptors.CalcNumRotatableBonds(mol)
    heavy_atoms = mol.GetNumHeavyAtoms()
    ring_count = rdMolDescriptors.CalcNumRings(mol)
    aromatic_rings = rdMolDescriptors.CalcNumAromaticRings(mol)
    fraction_csp3 = rdMolDescriptors.CalcFractionCSP3(mol)

    hetero_atoms = sum(
        1 for atom in mol.GetAtoms()
        if atom.GetAtomicNum() not in [1, 6]
    )

    oh_nh_count = sum(
        1 for atom in mol.GetAtoms()
        if atom.GetSymbol() in ["O", "N"] and atom.GetTotalNumHs() > 0
    )

    atom_count = mol.GetNumAtoms()

    aromatic_fraction = (
        aromatic_rings / ring_count
        if ring_count > 0 else 0
    )

    functional_groups = get_functional_groups(mol)

    descriptors_for_hsp = {
        "mw": mw,
        "logp": logp,
        "tpsa": tpsa,
        "hbd": hbd,
        "hba": hba,
        "rot_bonds": rot_bonds,
        "aromatic_rings": aromatic_rings,
        "fraction_csp3": fraction_csp3,
        "hetero_atoms": hetero_atoms
    }

    pseudo_hsp = estimate_pseudo_hsp(
        mol,
        descriptors_for_hsp,
        functional_groups
    )

    anchor_corrected = apply_anchor_correction(
    pseudo_hsp["delta_d_star"],
    pseudo_hsp["delta_p_star"],
    pseudo_hsp["delta_h_star"]
    )

    final_hsp = apply_functional_group_correction(
    anchor_corrected,
    functional_groups
    )

    nearest_anchors = get_nearest_solvent_anchors(
    final_hsp["delta_d_final"],
    final_hsp["delta_p_final"],
    final_hsp["delta_h_final"]
    )

    return {
        "input_smiles": req.smiles,
        "formula": formula,
        "molecular_weight": round(mw, 2),
        "logp": round(logp, 2),
        "tpsa": round(tpsa, 2),

        "hbd": hbd,
        "hba": hba,
        "rotatable_bonds": rot_bonds,
        "heavy_atoms": heavy_atoms,
        "ring_count": ring_count,
        "aromatic_rings": aromatic_rings,

        "fraction_csp3": round(fraction_csp3, 3),
        "hetero_atoms": hetero_atoms,
        "oh_nh_count": oh_nh_count,
        "atom_count": atom_count,
        "aromatic_fraction": round(aromatic_fraction, 3),

        "functional_groups": functional_groups,
        "pseudo_hsp": pseudo_hsp,
        "anchor_corrected_hsp": anchor_corrected,
        "final_hsp": final_hsp,

        "nearest_solvent_anchors": nearest_anchors,

        "status": "analyzed"
    }