# MtA - Gestion du Type de Bête

Module pour **Foundry VTT v14** compatible avec le système **Chronicles of Darkness 2e (`mta`)**, reprenant le style natif de la fiche de personnage.

## Fonctionnalités

### Type de Bête (sous les compétences)
Ajoute un panneau **Type de Bête** directement sous la section *Skills* dans l'onglet Attributs :
- **Bête normale** : aucun changement.
- **Bête monstrueuse** : `+2` en *Intimidation*.
- **Bête séductrice** : `+2` en *Persuasion*.
- **Bête dominante** : active le drapeau de la *Souillure du prédateur* (`system.predatorsTaintActive = true`), sans modificateur de compétence.

Les bonus s'intègrent directement dans le calcul des compétences (`raw`, `final`, `isModified`) et sont donc pris en compte par l'affichage vert et les jets de dés du système `mta`. Le module (panneau **Type de Bête**, modificateurs et bouton **Soins vampiriques**) s'applique exclusivement aux personnages **Vampire** (`characterType === "vampire"` et `characterVariant === "vampire"`), et est masqué sur les goules et tous les autres splats.

### Soins vampiriques (Vampires uniquement)
Ajoute un bouton de soin à côté de la calculatrice de la barre de vie sur les fiches de Vampire :
- Ouvre une fenêtre de dialogue permettant de choisir le nombre de blessures **contondantes**, **létales** et **aggravées** à guérir.
- Affiche le coût total en **points de sang (Vitae)** et la Vitae restante en temps réel.
- Déduit automatiquement la Vitae, met à jour la santé et publie un résumé dans le chat.
- Les coûts en sang par type de blessure sont configurables par le MJ dans les paramètres du module (par défaut : `1 pt de sang pour 2 blessures contondantes`, `1` létale, `5` aggravée).

## Compatibilité
- **Foundry VTT** : v14
- **Système** : `mta` (Chronicles of Darkness 2e)

## Installation
Dans Foundry VTT → *Modules complémentaires* → *Installer un module*, utilisez l'URL du manifeste :

```
https://github.com/El1xio/mta-beast-type/releases/latest/download/module.json
```

Ou décompressez `mta-beast-type.zip` depuis la dernière [release GitHub](https://github.com/El1xio/mta-beast-type/releases/latest) dans `Data/modules/`.
