"""Reproduce system 4 F6 three-wall sweep, then re-run with the companion.

Implements system 5 F1-F4 and system 4 F6 exactly as written. REPRO mode
reproduces the published table; COMPANION mode adds system 6's companion DPS.
"""
import sys

BASE_SUM = 50  # 12+10+8+10+10

def permille(num, den):  # integer permille, floor
    return (1000 * num) // den

def F1_damage(POW, enemyArmor, PEN=0):
    PEN = max(0, min(900, PEN))
    return max(1, POW - (enemyArmor * (1000 - PEN)) // 1000)

def F2_period(SPD):
    return max(200, min(2000, -(-10000 // SPD)))  # ceil

def F3_dr_permille(VIT, incomingPEN):
    armor = VIT  # ARMOR_PER_VIT = 1
    eff = max(0, (armor * (1000 - incomingPEN)) // 1000)
    # DR = min(0.75, eff/(eff+50)); as permille floored, capped 750
    return min(750, (1000 * eff) // (eff + 50))

def F4_maxHp(HP):
    return HP * 10

# ---- BossDef rows (system 4 F6 table) ----
WALLS = {
 'B5':  dict(axis='endurance', hp=0,    dmg=30, per=1300, armor=0,  inPEN=700, heal=0,   to=30),
 'B10': dict(axis='sustain',   hp=1500, dmg=14, per=1200, armor=12, inPEN=0,   heal=120, to=60),
 'B15': dict(axis='dual',      hp=400,  dmg=20, per=1300, armor=9,  inPEN=400, heal=100, to=40),
}
CORROSION_ONSET_SEC = 20

def hit_taken(VIT, w):
    dr = F3_dr_permille(VIT, w['inPEN'])
    return max(1, -(-(w['dmg'] * (1000 - dr)) // 1000))  # ceil

def hit_taken_corroded(VIT, w):
    armor = VIT
    eff_c = armor // 2
    dr = min(750, (1000 * eff_c) // (eff_c + 50))
    return max(1, -(-(w['dmg'] * (1000 - dr)) // 1000))

def damage_taken(ms, VIT, w, corrode=False):
    total = ms // w['per']
    if not corrode:
        return total * hit_taken(VIT, w)
    onset = CORROSION_ONSET_SEC * 1000
    pre = min(total, onset // w['per'])
    post = total - pre
    return pre * hit_taken(VIT, w) + post * hit_taken_corroded(VIT, w)

def evaluate(POW, SPD, VIT, HP, w, companion_dps_permille=0):
    """Return True if this build passes wall w. PEN=0 per system 4."""
    pdmg = F1_damage(POW, w['armor'], PEN=0)
    pper = F2_period(SPD)
    maxhp = F4_maxHp(HP)
    # netSwingPermille = playerDamage*1000 - healPerSec*playerPeriodMs
    net = pdmg * 1000 - w['heal'] * pper
    # companion adds steady dps: per hit for 1 sec? system 6: companionDpsMilli
    # net over a swing window: add companion dps * period/1000 worth of damage
    if companion_dps_permille:
        net += (companion_dps_permille * pper) // 1000
    if w['axis'] == 'endurance':
        return damage_taken(w['to']*1000, VIT, w) < maxhp
    # killable walls
    if net <= 0:
        return False
    netTTK = -(-(w['hp'] * 1000 // net)) * pper  # ceil(hp*1000/net)*period
    if netTTK > w['to']*1000:
        return False
    if w['axis'] == 'sustain':
        return damage_taken(netTTK, VIT, w) < maxhp
    # dual: corroded over full window
    return damage_taken(w['to']*1000, VIT, w, corrode=True) < maxhp

def grid(total):
    """POW 12..120 step4; SPD 10..50 step? ; VIT 10..108 step6; HP 10..150 step6; RES fills."""
    out = []
    for POW in range(12, 121, 4):
        for VIT in range(10, 109, 6):
            for HP in range(10, 151, 6):
                for SPD in range(10, 51, 1):
                    used = (POW-12)+(SPD-10)+(VIT-10)+(HP-10)
                    resp = total - BASE_SUM - used
                    if resp < 0: continue
                    RES = 8 + resp
                    if 8 <= RES <= 60:
                        out.append((POW,SPD,VIT,HP,RES))
    return out

if __name__ == '__main__':
    mode = sys.argv[1] if len(sys.argv)>1 else 'repro'
    print(f"mode={mode}")
    for total in (141,151,161):
        g = grid(total)
        print(f"total {total}: {len(g)} builds")
        if mode=='repro':
            for wk in ('B5','B10','B15'):
                n=sum(1 for (P,S,V,H,R) in g if evaluate(P,S,V,H,WALLS[wk]))
                print(f"   pass {wk}: {n}")

def grid2(total, ps=4, ss=1, vs=6, hs=6):
    out=[]
    for P in range(12,121,ps):
        for S in range(10,51,ss):
            for V in range(10,109,vs):
                for H in range(10,151,hs):
                    used=(P-12)+(S-10)+(V-10)+(H-10)
                    R=total-BASE_SUM-used
                    if 8<=R<=60: out.append((P,S,V,H,R))
    return out
