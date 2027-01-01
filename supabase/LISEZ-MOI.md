# Comptes, commandes et fidélité (Supabase)

Ce dossier garde la copie de ce qui est installé dans le projet Supabase `under-sport-chlef` (région Paris).

- `migrations/` : la base (tables, règles de points, droits). Les règles de fidélité sont dans la fonction `fidelite_regles()`.
- `functions/inscription` : création d'un compte client (numéro de téléphone et mot de passe).
- `functions/reinit-mdp` : mot de passe provisoire donné par le magasin à un client.

Les deux fonctions sont déployées sans vérification automatique du jeton : elles font leurs propres contrôles.
Le site n'utilise que la clé publique du projet. Un compte devient compte du magasin en passant son rôle à `admin` dans la table `profils`.
